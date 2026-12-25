import { globSync, readFileSync } from 'node:fs'
import initSqlJs, { type SqlJsStatic } from 'sql.js'
import { beforeAll, describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { validerFichier, type Exercice, type Td } from '../src/contenu/schema.ts'
import { executer, verifierSql } from '../src/moteurs/banc-sql.ts'
import { graines, remplir } from '../src/moteurs/jeux-sql.ts'

let SQL: SqlJsStatic
beforeAll(async () => void (SQL = await initSqlJs()))

const tds = globSync('../content/**/td-*.yaml').map((f) => validerFichier(f, parse(readFileSync(f, 'utf8'))) as Td).filter((t) => t.langage === 'sql')
const exercices: [string, Exercice][] = tds.flatMap((t) => [
  ...t.parties.flatMap((p) => p.questions).filter((q) => q.code).map((q): [string, Exercice] => [`${t.id} ${q.num}`, q.code!]),
  ...t.morceaux.flatMap((m): [string, Exercice][] => [[`${m.id} écrire`, m.ecrire], [`${m.id} refaire`, m.refaire]]),
])

describe('solutions SQL', () => {
  it.each(exercices)('%s : la solution est acceptée et renvoie des lignes', (_, ex) => {
    const r = verifierSql(SQL, ex.solution, ex)
    expect(r.erreur).toBeNull()
    expect(r.verdict).toEqual({ juste: true, message: 'Résultat exact.' })
    expect(r.tableau!.total).toBeGreaterThan(0)
  })

  it.each(exercices.filter(([, ex]) => /LIMIT/.test(ex.solution) && ex.verif.ordre))('%s : aucune égalité à la limite', (_, ex) => {
    for (const g of graines) {
      const db = new SQL.Database()
      remplir(db, ex.jeu, g)
      const n = Number(ex.solution.match(/LIMIT (\d+)/)![1])
      const t = executer(db, ex.solution.replace(/LIMIT \d+/, ''), ex.jeu).lignes
      const col = ex.verif.ordre![0]
      if (t.length > n) expect(t[n - 1][col]).not.toBe(t[n][col])
    }
  })

  it.each(tds.flatMap((t) => t.morceaux).map((m) => [m.id, m] as const))('%s : trous, lignes et pièges correspondent à la solution', (_, m) => {
    for (const passe of m.trous) {
      let pos = 0
      for (const mot of passe) {
        const i = m.ecrire.solution.indexOf(mot, pos)
        expect(i, `« ${mot} »`).toBeGreaterThanOrEqual(0)
        pos = i + mot.length
      }
    }
    const nb = m.ecrire.solution.trimEnd().split('\n').length
    const couvertes = m.lignes.flatMap(({ l }) => (Array.isArray(l) ? Array.from({ length: l[1] - l[0] + 1 }, (_, i) => l[0] + i) : [l]))
    expect(couvertes).toEqual(Array.from({ length: nb }, (_, i) => i + 1))
    for (const p of m.pieges) expect(m.ecrire.solution).not.toMatch(new RegExp(p.si, 'i'))
    expect(m.predire.choix.filter((c) => c.juste)).toHaveLength(1)
  })
})

describe('tolérance et explications', () => {
  const q = (n: string) => exercices.find(([nom]) => nom === `tp1-sql ${n}`)![1]
  const dire = (code: string, n: string) => {
    const r = verifierSql(SQL, code, q(n))
    return r.erreur ?? (r.verdict!.juste ? 'juste' : r.verdict!.message)
  }
  it('accepte une autre écriture correcte', () => {
    expect(dire("SELECT title FROM movie WHERE movieId IN (SELECT movieId FROM tag WHERE tag='funny') GROUP BY title", 'Q19')).toBe('juste')
    expect(dire('SELECT AVG(rating), title, COUNT(rating) FROM rating, movie WHERE rating.movieId = movie.movieId GROUP BY movie.movieId', 'Q11')).toBe('juste')
    expect(dire('SELECT movieId, title, genres FROM movie ORDER BY title LIMIT 10', 'Q1')).toBe('juste')
  })
  it('explique une erreur précise', () => {
    expect(dire('SELECT COUNT(*) FROM rating WHERE rating = 5', 'Q9')).toMatch(/valeurs/)
    expect(dire('SELECT movieId FROM rating WHERE COUNT(*) > 3', 'Q9')).toMatch(/HAVING/)
    expect(dire('SELECT titre FROM movie', 'Q1')).toMatch(/« titre » n’existe pas/)
    expect(dire(q('Q13').solution.replace('DESC', 'ASC'), 'Q13')).not.toBe('juste')
    expect(dire(q('Q18').solution.replace('ORDER BY nb DESC\nLIMIT 20', 'ORDER BY tag LIMIT 20'), 'Q18')).not.toBe('juste')
  })
  it('refuse une valeur écrite en dur', () => {
    expect(dire('SELECT 160', 'Q2')).toBe('juste')
    const vrai = verifierSql(SQL, q('Q4').solution).tableau!.lignes[0][0]
    expect(typeof vrai).toBe('number')
    const cinq = verifierSql(SQL, q('Q21').solution).tableau!.lignes
    const enDur = cinq.map((l) => `SELECT ${l.join(',')}`).join(' UNION ALL ')
    expect(dire(enDur, 'Q21')).toMatch(/second jeu/)
  })
})
