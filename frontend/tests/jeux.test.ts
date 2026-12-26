import { describe, expect, it } from 'vitest'
import { banqueAssocie, banqueDefi, generateur, melanger, pointsManche, tirage, tirageAssocie, tirageLigne } from '../src/moteurs/jeux.ts'
import { tousMorceaux } from '../src/contenu/index.ts'
import type { MorceauSitue } from '../src/contenu/index.ts'

const faux = (id: string, matiere: string, choix: [string, boolean][]): MorceauSitue =>
  ({
    td: { id: 't-' + id, matiere, titre: 'TD ' + id } as MorceauSitue['td'],
    morceau: { id, titre: 'Atelier ' + id, predire: { question: 'Q ' + id, code: 'x=1', choix: choix.map(([texte, juste]) => ({ texte, juste, pourquoi: 'car ' + texte })) } } as MorceauSitue['morceau'],
  }) as MorceauSitue

describe('générateur déterministe', () => {
  it('rend la même suite pour la même graine', () => {
    const a = generateur(42), b = generateur(42)
    expect([a(), a(), a()]).toEqual([b(), b(), b()])
  })
  it('diffère selon la graine', () => {
    expect(generateur(1)()).not.toEqual(generateur(2)())
  })
})

describe('melanger', () => {
  it('garde les mêmes éléments (permutation)', () => {
    const xs = [1, 2, 3, 4, 5]
    expect([...melanger(xs, generateur(7))].sort((a, b) => a - b)).toEqual(xs)
  })
  it('ne modifie pas le tableau d’origine', () => {
    const xs = [1, 2, 3]
    melanger(xs, generateur(7))
    expect(xs).toEqual([1, 2, 3])
  })
})

describe('banqueDefi', () => {
  const morceaux = [
    faux('a', 'ctaq', [['bon', true], ['faux1', false], ['faux2', false]]),
    faux('b', 'llm', [['x', false], ['y', true], ['z', false]]),
  ]
  it('transforme chaque atelier en manche, bonne = index du juste', () => {
    const banque = banqueDefi(morceaux)
    expect(banque).toHaveLength(2)
    expect(banque[0].choix[banque[0].bonne]).toBe('bon')
    expect(banque[1].choix[banque[1].bonne]).toBe('y')
    expect(banque[0].cle).toBe('t-a/a')
  })
  it('filtre par matière', () => {
    expect(banqueDefi(morceaux, 'llm').map((m) => m.matiere)).toEqual(['llm'])
  })
  it('ignore une question sans bonne réponse', () => {
    expect(banqueDefi([faux('c', 'ctaq', [['a', false], ['b', false], ['c', false]])])).toHaveLength(0)
  })
})

describe('tirage', () => {
  const banque = banqueDefi([
    faux('a', 'ctaq', [['bonA', true], ['a2', false], ['a3', false]]),
    faux('b', 'ctaq', [['b1', false], ['bonB', true], ['b3', false]]),
    faux('c', 'ctaq', [['c1', false], ['c2', false], ['bonC', true]]),
  ])
  it('tire n manches, déterministe par graine', () => {
    expect(tirage(banque, 2, 5).map((m) => m.cle)).toEqual(tirage(banque, 2, 5).map((m) => m.cle))
    expect(tirage(banque, 3, 5)).toHaveLength(3)
  })
  it('après mélange des choix, `bonne` pointe toujours la bonne réponse', () => {
    const attendu: Record<string, string> = { 't-a/a': 'bonA', 't-b/b': 'bonB', 't-c/c': 'bonC' }
    for (const m of tirage(banque, 3, 99)) expect(m.choix[m.bonne]).toBe(attendu[m.cle])
  })
  it('ne dépasse pas la taille de la banque', () => {
    expect(tirage(banque, 99, 1)).toHaveLength(3)
  })
})

describe('pointsManche', () => {
  it('rend 0 pour une mauvaise réponse', () => {
    expect(pointsManche(false, 1000, 5)).toBe(0)
  })
  it('récompense la rapidité', () => {
    expect(pointsManche(true, 500, 0)).toBeGreaterThan(pointsManche(true, 15000, 0))
  })
  it('ajoute un bonus de série plafonné', () => {
    expect(pointsManche(true, 10000, 3)).toBe(pointsManche(true, 10000, 0) + 30)
    expect(pointsManche(true, 10000, 50)).toBe(pointsManche(true, 10000, 10))
  })
})

describe('banque réelle du site', () => {
  it('fournit des questions sur plusieurs matières', () => {
    const banque = banqueDefi(tousMorceaux)
    expect(banque.length).toBeGreaterThan(100)
    expect(new Set(banque.map((m) => m.matiere)).size).toBeGreaterThan(3)
    for (const m of banque) expect(m.choix[m.bonne]).toBeTypeOf('string')
  })
})

const carte = (recto: string, verso: string, matiere: string) => ({ recto, verso, matiere }) as import('../src/moteurs/jeux.ts').CarteSituee

describe('banqueAssocie / tirageAssocie', () => {
  const cartes = [carte('RDD', 'collection distribuée', 'tdm'), carte('map', 'transforme chaque élément', 'tdm'), carte('BM25', 'score lexical', 'llm')]
  it('filtre par matière et garde recto/verso', () => {
    const b = banqueAssocie(cartes, 'tdm')
    expect(b).toHaveLength(2)
    expect(b.map((p) => p.recto).sort()).toEqual(['RDD', 'map'])
  })
  it('tire n paires, deux colonnes de même taille, clés appariées', () => {
    const paquet = tirageAssocie(banqueAssocie(cartes), 3, 7)
    expect(paquet.gauche).toHaveLength(3)
    expect(paquet.droite).toHaveLength(3)
    expect(new Set(paquet.gauche.map((g) => g.cle))).toEqual(new Set(paquet.droite.map((d) => d.cle)))
  })
  it('est déterministe par graine', () => {
    const a = tirageAssocie(banqueAssocie(cartes), 3, 42)
    const b = tirageAssocie(banqueAssocie(cartes), 3, 42)
    expect(a).toEqual(b)
  })
})

const fauxCode = (id: string, matiere: string, langage: string, solution: string): MorceauSitue =>
  ({
    td: { id: 't-' + id, matiere, titre: 'TD ' + id } as MorceauSitue['td'],
    morceau: { id, titre: 'Atelier ' + id, langage, ecrire: { solution } } as MorceauSitue['morceau'],
  }) as MorceauSitue

describe('tirageLigne', () => {
  const morceaux = [
    fauxCode('a', 'tdm', 'python', 'total = rdd.map(lambda x: x + 1)\nresultat = total.reduce(add)\nreturn resultat'),
    fauxCode('b', 'tdm', 'python', 'compte = rdd.filter(lambda x: x > 0)\nvaleurs = compte.collect()\nprint(valeurs)'),
    fauxCode('c', 'tdm', 'python', 'paires = rdd.flatMap(decouper)\ngroupes = paires.groupByKey()\nreturn groupes.count()'),
  ]
  it('masque une ligne et propose 4 choix dont la bonne', () => {
    const manches = tirageLigne(morceaux, 'tdm', 3, 5)
    expect(manches.length).toBeGreaterThan(0)
    for (const m of manches) {
      expect(m.choix).toHaveLength(4)
      expect(m.choix[m.bonne]).toBeTypeOf('string')
      expect(m.code).toContain('▮')
      expect(new Set(m.choix).size).toBe(4) // pas de doublon
    }
  })
  it('est déterministe par graine', () => {
    expect(tirageLigne(morceaux, 'tdm', 3, 9).map((m) => m.cle)).toEqual(tirageLigne(morceaux, 'tdm', 3, 9).map((m) => m.cle))
  })
})
