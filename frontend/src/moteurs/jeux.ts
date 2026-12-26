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

// ------------------------------------------------------------------
// Jeu « Associe » : relier chaque terme à son explication (flashcards).
// ------------------------------------------------------------------

export interface CarteSituee { recto: string; verso: string; matiere: IdMatiere }
export interface PaireAssocie { cle: string; recto: string; verso: string }
export interface PaquetAssocie {
  gauche: { cle: string; texte: string }[]
  droite: { cle: string; texte: string }[]
}

/** Construit la banque de paires à partir des flashcards, éventuellement filtrée par matière. */
export function banqueAssocie(cartes: readonly CarteSituee[], matiere?: IdMatiere): PaireAssocie[] {
  const b: PaireAssocie[] = []
  cartes.forEach((c, i) => {
    if (matiere && c.matiere !== matiere) return
    if (!c.recto.trim() || !c.verso.trim()) return
    b.push({ cle: String(i), recto: c.recto, verso: c.verso }) // l'index sert de clé unique
  })
  return b
}

/** Tire `n` paires et mélange séparément les deux colonnes, de façon déterministe. */
export function tirageAssocie(paires: readonly PaireAssocie[], n: number, graine: number): PaquetAssocie {
  const rnd = generateur(graine)
  const choisies = melanger(paires, rnd).slice(0, Math.max(0, Math.min(n, paires.length)))
  return {
    gauche: melanger(choisies, rnd).map((p) => ({ cle: p.cle, texte: p.recto })),
    droite: melanger(choisies, rnd).map((p) => ({ cle: p.cle, texte: p.verso })),
  }
}

// ------------------------------------------------------------------
// Jeu « Ligne manquante » : retrouver la ligne de code cachée.
// ------------------------------------------------------------------

export interface MancheLigne {
  matiere: IdMatiere
  cle: string
  titre: string
  langage: string
  code: string // la solution avec une ligne masquée
  choix: string[] // 4 lignes possibles, dont une seule juste
  bonne: number
}

/** Marque visible de la ligne à retrouver. */
export const TROU = '▮▮▮▮▮▮'

/** Lignes d'une solution qu'on peut cacher : ni vides, ni triviales (accolades, commentaires). */
function lignesJouables(solution: string): { i: number; texte: string }[] {
  return solution.split('\n')
    .map((l, i) => ({ i, texte: l.trim() }))
    .filter((x) => x.texte.length >= 5 && !/^[#/]/.test(x.texte) && !/^[{}()[\]\;,]+$/.test(x.texte))
}

/**
 * Tire `n` manches « ligne manquante ». Pour chaque atelier retenu (filtré par matière),
 * on cache une ligne de sa solution et on propose trois autres lignes du même langage,
 * tirées de l'ensemble des ateliers. Déterministe par graine.
 */
export function tirageLigne(morceaux: readonly MorceauSitue[], matiere: IdMatiere | undefined, n: number, graine: number): MancheLigne[] {
  const rnd = generateur(graine)
  const pool: Record<string, string[]> = {}
  for (const { morceau } of morceaux) {
    for (const { texte } of lignesJouables(morceau.ecrire.solution)) (pool[morceau.langage] ??= []).push(texte)
  }
  const manches: MancheLigne[] = []
  for (const { morceau, td } of melanger(morceaux, rnd)) {
    if (matiere && td.matiere !== matiere) continue
    const jouables = lignesJouables(morceau.ecrire.solution)
    if (jouables.length === 0) continue
    const cible = jouables[Math.floor(rnd() * jouables.length)]
    const distracteurs = [...new Set(pool[morceau.langage])].filter((t) => t !== cible.texte)
    if (distracteurs.length < 3) continue
    const choix = melanger([cible.texte, ...melanger(distracteurs, rnd).slice(0, 3)], rnd)
    const lignes = morceau.ecrire.solution.split('\n')
    lignes[cible.i] = lignes[cible.i].replace(/\S.*$/, TROU) // garde l'indentation, masque le contenu
    manches.push({
      matiere: td.matiere, cle: `${td.id}/${morceau.id}`, titre: morceau.titre, langage: morceau.langage,
      code: lignes.join('\n'), choix, bonne: choix.indexOf(cible.texte),
    })
    if (manches.length >= n) break
  }
  return manches
}
