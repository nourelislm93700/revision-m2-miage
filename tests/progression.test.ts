import { describe, expect, it } from 'vitest'
import { joursAvant } from '../src/etat/dates.ts'
import { ajouterErreur, etatVide, lireImport, noterCarte, noterNiveau, resoudreErreur, statut } from '../src/etat/progression.ts'

describe('statut d’un code', () => {
  it('n’est acquis qu’après les niveaux 5 et 6 sans aide, deux jours différents', () => {
    let e = noterNiveau(etatVide(), 'm', 5, true, '2026-12-26')
    expect(statut(e, 'm')).toBe('écrit')
    e = noterNiveau(e, 'm', 6, true, '2026-12-26')
    expect(statut(e, 'm')).toBe('écrit')
    e = noterNiveau(e, 'm', 6, true, '2026-12-27')
    expect(statut(e, 'm')).toBe('acquis')
  })
  it('ne compte pas une réussite avec aide', () => {
    let e = noterNiveau(etatVide(), 'm', 5, false, '2026-12-26')
    e = noterNiveau(e, 'm', 6, true, '2026-12-27')
    expect(statut(e, 'm')).toBe('en cours')
  })
  it('garde la réussite sans aide', () => {
    const e = noterNiveau(etatVide(), 'm', 5, true, '2026-12-26')
    expect(noterNiveau(e, 'm', 5, false, '2026-12-27')).toBe(e)
  })
})

it('espace les cartes sues et ramène les cartes ratées au jour même', () => {
  let e = noterCarte(etatVide(), 'c', true, '2026-12-30')
  expect(e.cartes.c).toEqual({ boite: 0, du: '2026-12-31' })
  e = noterCarte(e, 'c', true, '2026-12-31')
  expect(e.cartes.c.du).toBe('2027-01-02')
  expect(noterCarte(e, 'c', false, '2027-01-02').cartes.c).toEqual({ boite: 0, du: '2027-01-02' })
})

it('compte les jours avant un examen', () => {
  expect(joursAvant('2027-01-05T09:00', '2026-12-25')).toBe(11)
})

it('résout une erreur puis la rouvre si elle revient', () => {
  const err = { id: 'x', lien: '#/', titre: 't', detail: 'd' }
  let e = resoudreErreur(ajouterErreur(etatVide(), err), 'x')
  expect(e.erreurs[0].resolue).toBe(true)
  e = ajouterErreur(e, err)
  expect(e.erreurs).toHaveLength(1)
  expect(e.erreurs[0].resolue).toBe(false)
})

it('refuse un import qui n’est pas une progression', () => {
  expect(() => lireImport('{}')).toThrow(/pas un export/)
  expect(() => lireImport('abc')).toThrow(/JSON/)
  expect(() => lireImport('{"version":1,"erreurs":{}}')).toThrow(/erreurs/)
  expect(lireImport(JSON.stringify(etatVide()))).toEqual(etatVide())
})
