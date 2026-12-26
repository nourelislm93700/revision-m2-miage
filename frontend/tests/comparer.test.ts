import { describe, expect, it } from 'vitest'
import { comparer, expliquerErreurSql } from '../src/moteurs/comparer.ts'
import type { Tableau } from '../src/moteurs/jeux-sql.ts'
import type { Verification } from '../src/contenu/schema.ts'

const T = (colonnes: string[], lignes: (string | number | null)[][]): Tableau => ({ colonnes, lignes })
const V = (v: Partial<Verification> = {}): Verification => v as Verification

describe('comparer : résultats SQL', () => {
  it('accepte un résultat identique', () => {
    expect(comparer(T(['a'], [[1], [2]]), T(['a'], [[1], [2]]), V()).juste).toBe(true)
  })

  it('refuse un mauvais nombre de colonnes', () => {
    const r = comparer(T(['a'], [[1]]), T(['a', 'b'], [[1, 2]]), V())
    expect(r.juste).toBe(false)
    expect(r.message).toMatch(/colonne/)
  })

  it('accepte des noms de colonnes libres et un autre ordre de colonnes', () => {
    // attendu (a,b) = (1,2) ; obtenu (y,x) = (2,1) : une permutation des colonnes recolle
    expect(comparer(T(['y', 'x'], [[2, 1]]), T(['a', 'b'], [[1, 2]]), V()).juste).toBe(true)
  })

  it('tolère un arrondi au-delà de deux décimales', () => {
    expect(comparer(T(['a'], [[1.239]]), T(['a'], [[1.241]]), V()).juste).toBe(true)
  })

  it('signale trop de lignes avec une piste', () => {
    const r = comparer(T(['a'], [[1], [2], [3]]), T(['a'], [[1], [2]]), V())
    expect(r.juste).toBe(false)
    expect(r.message).toMatch(/GROUP BY|DISTINCT|jointure/)
  })

  it('signale trop peu de lignes avec une piste', () => {
    const r = comparer(T(['a'], [[1]]), T(['a'], [[1], [2]]), V())
    expect(r.message).toMatch(/trop strict|LIMIT/)
  })

  it('nomme la colonne dont les valeurs diffèrent', () => {
    const r = comparer(T(['a'], [[1], [3]]), T(['a'], [[1], [2]]), V())
    expect(r.juste).toBe(false)
    expect(r.message).toMatch(/« a »/)
  })

  it('détecte des valeurs mal associées (jointure)', () => {
    const r = comparer(T(['a', 'b'], [[1, 20], [2, 10]]), T(['a', 'b'], [[1, 10], [2, 20]]), V())
    expect(r.juste).toBe(false)
    expect(r.message).toMatch(/mal associées|jointure/)
  })

  it('vérifie l’ordre demandé (ORDER BY)', () => {
    const bon = comparer(T(['a'], [[1], [2], [3]]), T(['a'], [[1], [2], [3]]), V({ ordre: [0] }))
    expect(bon.juste).toBe(true)
    const mauvais = comparer(T(['a'], [[2], [1], [3]]), T(['a'], [[1], [2], [3]]), V({ ordre: [0] }))
    expect(mauvais.juste).toBe(false)
    expect(mauvais.message).toMatch(/ordre/)
  })

  describe('échantillon', () => {
    it('accepte le bon nombre de lignes issues de la table', () => {
      expect(comparer(T(['a'], [[1], [2]]), T(['a'], [[1], [2], [3]]), V({ echantillon: 2 })).juste).toBe(true)
    })
    it('refuse un mauvais nombre de lignes', () => {
      expect(comparer(T(['a'], [[1], [2], [3]]), T(['a'], [[1], [2], [3]]), V({ echantillon: 2 })).message).toMatch(/LIMIT/)
    })
    it('refuse une ligne étrangère à la table', () => {
      expect(comparer(T(['a'], [[1], [9]]), T(['a'], [[1], [2], [3]]), V({ echantillon: 2 })).message).toMatch(/ne viennent pas/)
    })
  })
})

describe('expliquerErreurSql', () => {
  it.each([
    ['no such column: titre', /« titre » n’existe pas/],
    ['no such table: films', /« films » n’existe pas/],
    ['near "FROM": syntax error', /près de « FROM »/],
    ['ambiguous column name: id', /plusieurs tables/],
    ['misuse of aggregate function MAX()', /HAVING/],
  ])('traduit « %s »', (msg, attendu) => {
    expect(expliquerErreurSql(msg)).toMatch(attendu)
  })

  it('laisse passer un message inconnu', () => {
    expect(expliquerErreurSql('boom inattendu')).toBe('boom inattendu')
  })
})
