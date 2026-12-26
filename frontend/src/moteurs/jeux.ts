// Moteur des petits jeux de révision. Logique pure (aucune dépendance au DOM) :
// une page peut l'appeler et afficher les manches. Les blocs « predire » des ateliers
// (une question, un extrait de code, des choix dont un seul juste) forment la banque.
import type { IdMatiere } from '../config.ts'
import type { MorceauSitue } from '../contenu/index.ts'

/** Une manche du Défi éclair : une question à choix, prête à afficher. */
export interface MancheDefi {
  matiere: IdMatiere
  cle: string // td.id/morceau.id, pour tracer d'où vient la question
  titre: string // le titre de l'atelier d'origine
  question: string
  code?: string
  choix: string[]
  bonne: number // index de la bonne réponse dans `choix`
  pourquoi: string // explication, à montrer après coup
}

/** Générateur pseudo-aléatoire déterministe (mulberry32) : même graine, même suite. */
export function generateur(graine: number): () => number {
  let a = graine >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Mélange de Fisher-Yates, sans modifier le tableau d'origine. */
export function melanger<T>(xs: readonly T[], rnd: () => number): T[] {
  const r = [...xs]
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[r[i], r[j]] = [r[j], r[i]]
  }
  return r
}

/** Construit la banque de questions à partir des ateliers, éventuellement filtrée par matière. */
export function banqueDefi(morceaux: readonly MorceauSitue[], matiere?: IdMatiere): MancheDefi[] {
  const banque: MancheDefi[] = []
  for (const { morceau, td } of morceaux) {
    if (matiere && td.matiere !== matiere) continue
    const p = morceau.predire
    const bonne = p.choix.findIndex((c) => c.juste)
    if (bonne < 0) continue // sécurité : une question sans bonne réponse est ignorée
    banque.push({
      matiere: td.matiere,
      cle: `${td.id}/${morceau.id}`,
      titre: morceau.titre,
      question: p.question,
      code: p.code,
      choix: p.choix.map((c) => c.texte),
      bonne,
      pourquoi: p.choix[bonne].pourquoi,
    })
  }
  return banque
}

/** Tire `n` manches de la banque et mélange les choix de chacune, de façon déterministe. */
export function tirage(banque: readonly MancheDefi[], n: number, graine: number): MancheDefi[] {
  const rnd = generateur(graine)
  return melanger(banque, rnd)
    .slice(0, Math.max(0, Math.min(n, banque.length)))
    .map((m) => {
      const ordre = melanger(m.choix.map((_, i) => i), rnd)
      return { ...m, choix: ordre.map((i) => m.choix[i]), bonne: ordre.indexOf(m.bonne) }
    })
}

/**
 * Points d'une manche : 0 si faux, sinon 100 de base, bonus de rapidité décroissant
 * (jusqu'à +100 pour une réponse quasi immédiate, 0 au-delà de 20 s), et bonus de série.
 */
export function pointsManche(juste: boolean, ms: number, serie: number): number {
  if (!juste) return 0
  const rapidite = Math.max(0, Math.round(100 * (1 - Math.min(ms, 20000) / 20000)))
  const bonusSerie = Math.min(serie, 10) * 10
  return 100 + rapidite + bonusSerie
}
