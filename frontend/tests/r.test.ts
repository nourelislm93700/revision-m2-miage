import { globSync, readFileSync } from 'node:fs'
import { WebR } from 'webr'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { validerFichier, type Exercice, type Td } from '../src/contenu/schema.ts'

// Vite n'est pas là pour « ?raw » dans Node : on lit les mêmes fichiers.
let r: WebR
beforeAll(async () => {
  r = new WebR({ interactive: false })
  await r.init()
  for (const f of ['tidy', 'banc']) await r.evalRVoid(readFileSync(`src/moteurs/${f}.R`, 'utf8'))
}, 60_000)
afterAll(() => r.close())

interface Test { nom: string; attendu: string; obtenu: string | null; juste: boolean; erreur: { message: string; conseil: string } | null }
async function verifier(code: string, ex: Pick<Exercice, 'solution' | 'verif'>) {
  const t = ex.verif.tests ?? []
  const env = { code, solution: ex.solution, noms: t.map((x) => x.nom), appels: t.map((x) => x.appel), attendus: t.map((x) => x.attendu) }
  return JSON.parse(await r.evalRString('verifier(code, solution, noms, appels, attendus)', { env })) as { tests: Test[]; erreur: { message: string; ligne: number | null; conseil: string } | null; sortie: string }
}
const essai = (code: string, appel: string, attendu: string) => verifier(code, { solution: '', verif: { tests: [{ nom: 't', appel, attendu }] } })

const tds = globSync('../content/**/td-*.yaml').map((f) => validerFichier(f, parse(readFileSync(f, 'utf8'))) as Td).filter((t) => t.langage === 'r')
const exercices: [string, Exercice][] = tds.flatMap((t) => [
  ...t.parties.flatMap((p) => p.questions).filter((q) => q.code).map((q): [string, Exercice] => [q.num, q.code!]),
  ...t.morceaux.flatMap((m): [string, Exercice][] => [[`${m.id} écrire`, m.ecrire], [`${m.id} refaire`, m.refaire]]),
])

describe('solutions R', () => {
  it.each(exercices)('%s : la solution passe, le code de départ non', async (_, e) => {
    const bon = await verifier(e.solution, e)
    expect(bon.erreur).toBeNull()
    expect(bon.tests.length).toBeGreaterThan(0)
    expect(bon.tests.filter((t) => !t.juste)).toEqual([])
    const vide = await verifier(e.depart, e)
    expect(vide.erreur !== null || vide.tests.some((t) => !t.juste)).toBe(true)
  })
  it.each(tds.flatMap((t) => t.morceaux).map((m) => [m.id, m] as const))('%s : trous et lignes correspondent à la solution', (_, m) => {
    for (const passe of m.trous) {
      let pos = 0
      for (const mot of passe) {
        const i = m.ecrire.solution.indexOf(mot, pos)
        expect(i, `« ${mot} »`).toBeGreaterThanOrEqual(0)
        pos = i + mot.length
      }
    }
    const vues = m.lignes.flatMap(({ l }) => (Array.isArray(l) ? Array.from({ length: l[1] - l[0] + 1 }, (_, i) => l[0] + i) : [l]))
    expect(vues).toEqual(Array.from({ length: m.ecrire.solution.trimEnd().split('\n').length }, (_, i) => i + 1))
    for (const p of m.pieges) expect(m.ecrire.solution, p.alors).not.toMatch(new RegExp(p.si, 'i'))
    expect(m.predire.choix.filter((c) => c.juste)).toHaveLength(1)
  })
})

describe('verbes dplyr et purrr reproduits', () => {
  const d = 'd <- data.frame(g = c("b", "a", "b"), v = c(1, 2, 5))\n'
  it.each([
    ['d %>% filter(g == "b", v > 1)', 'data.frame(g = "b", v = 5)'],
    ['d |> group_by(g) |> summarise(m = mean(v), n = n())', 'data.frame(g = c("a", "b"), m = c(2, 3), n = c(1L, 2L))'],
    ['d %>% mutate(w = v * 2, z = w + 1) %>% select(-g, -v)', 'data.frame(w = c(2, 4, 10), z = c(3, 5, 11))'],
    ['d %>% group_by(g) %>% mutate(part = v / sum(v)) %>% ungroup() %>% pull(part)', 'c(1/6, 1, 5/6)'],
    ['d %>% arrange(desc(v)) %>% dplyr::select(v)', 'data.frame(v = c(5, 2, 1))'],
    ['d %>% count(g, sort = TRUE)', 'data.frame(g = c("b", "a"), n = c(2L, 1L))'],
    ['map_dbl(list(1:3, 4:6), mean)', 'c(2, 5)'],
    ['map_chr(c("a", "b"), ~ paste0(.x, "!"))', 'c("a!", "b!")'],
    ['d %>% .$v', 'c(1, 2, 5)'],
  ])('%s', async (appel, attendu) => expect((await essai(d, appel, attendu)).tests[0]).toMatchObject({ juste: true, erreur: null }))
  it('signale un résultat faux et explique les erreurs', async () => {
    expect((await essai(d, 'd %>% filter(v > 1)', 'data.frame(g = "a", v = 2)')).tests[0].juste).toBe(false)
    expect((await essai(d, '0.9441', '0.9489')).tests[0].juste).toBe(false)
    expect((await essai(`${d}d %>% filter(g = "b")`, '1', '1')).erreur).toMatchObject({ ligne: 2 })
    expect((await essai('x <- mean(c(1, 2)', '1', '1')).erreur?.conseil).toContain('fermée')
    expect((await essai('maen(1)', '1', '1')).erreur?.conseil).toContain('orthographe')
    expect((await essai('library(ggplot2)', '1', '1')).erreur?.message).toContain('RStudio')
  })
})
