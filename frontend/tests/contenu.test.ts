import { globSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { validerFichier, type Quiz, type Td } from '../src/contenu/schema.ts'

const fichiers = globSync('../content/**/*.yaml').sort()
const lire = (f: string) => validerFichier(f, parse(readFileSync(f, 'utf8')))

describe('contenu', () => {
  it.each(fichiers)('%s respecte le schéma', (f) => void lire(f))

  it('n’a aucun identifiant en double', () => {
    const ids = fichiers.flatMap((f) => {
      const c = lire(f)
      if ('questions' in c) return [...c.questions, ...c.cartes].map((x) => x.id)
      return 'morceaux' in c ? c.morceaux.map((m) => m.id) : []
    })
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([])
  })

  // Les notes sont affichées telles quelles : des ** ou des ` se verraient à l'écran.
  it.each(fichiers.filter((f) => /td-[^/\\]*$/.test(f)))('%s : pas de mise en forme dans les notes', (f) => {
    const notes = (lire(f) as Td).parties.flatMap((p) => p.questions).map((q) => q.note ?? '')
    expect(notes.filter((n) => /\*\*|`/.test(n))).toEqual([])
  })

  it.each(fichiers.filter((f) => /quiz-[^/\\]*$/.test(f)))('%s a des réponses cohérentes', (f) => {
    for (const q of (lire(f) as Quiz).questions) {
      if (q.type === 'unique') expect(q.choix.filter((c) => c.juste), q.id).toHaveLength(1)
      if (q.type === 'multiple') expect(q.choix.some((c) => c.juste), q.id).toBe(true)
      if (q.type === 'associer') for (const p of q.paires) expect(q.options, q.id).toContain(p.droite)
    }
  })

  // Les liens « revoir » (#/cours/<matiere>/<coursId>/<sectionId>) doivent pointer vers une section qui existe.
  it('n’a aucun lien « revoir » cassé', () => {
    const matiere = (f: string) => f.split(/[/\\]/).at(-2)!
    const sections = new Set<string>()
    const coursIds = new Set<string>()
    for (const f of fichiers) {
      const c = lire(f) as { id?: string; sections?: { id: string }[] }
      if (c.sections && c.id) {
        coursIds.add(`${matiere(f)}/${c.id}`)
        for (const s of c.sections) sections.add(`${matiere(f)}/${c.id}/${s.id}`)
      }
    }
    const casses: string[] = []
    for (const f of fichiers) {
      for (const m of readFileSync(f, 'utf8').matchAll(/#\/cours\/([^\s"'`)]+)/g)) {
        const p = m[1].replace(/[.,]+$/, '').split('/')
        if (p.length >= 3 && !sections.has(p.slice(0, 3).join('/'))) casses.push(`${f} → #/cours/${m[1]}`)
        else if (p.length === 2 && !coursIds.has(p.join('/'))) casses.push(`${f} → #/cours/${m[1]}`)
      }
    }
    expect(casses).toEqual([])
  })
})
