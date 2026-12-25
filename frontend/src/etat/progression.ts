import { ajouterJours, jour } from './dates.ts'

export interface Reussite {
  le: string
  /** Vrai si aucun indice ni corrigé n'a été ouvert avant la réussite. */
  sansAide: boolean
}

export interface Erreur {
  id: string
  le: string
  lien: string
  titre: string
  detail: string
  resolue: boolean
}

export interface Etat {
  version: 1
  /** Date du dernier changement, en millisecondes. Départage le navigateur et l'API. */
  maj: number
  /** Ateliers : morceau > niveau > réussite. */
  niveaux: Record<string, Record<number, Reussite>>
  questions: Record<string, { le: string; juste: boolean }>
  sections: Record<string, string>
  cartes: Record<string, { boite: number; du: string }>
  reponses: Record<string, string>
  brouillons: Record<string, string>
  /** Dernier jour où un indice ou une correction a été ouvert. */
  aides: Record<string, string>
  erreurs: Erreur[]
  examens: { le: string; note: number; sur: number; minutes: number }[]
}

export const etatVide = (): Etat => ({
  version: 1, maj: 0, niveaux: {}, questions: {}, sections: {}, cartes: {}, reponses: {}, brouillons: {}, aides: {}, erreurs: [], examens: [],
})

/** Une réussite sans aide n'est jamais remplacée par une réussite avec aide. */
export function noterNiveau(etat: Etat, morceau: string, niveau: number, sansAide: boolean, le = jour()): Etat {
  const avant = etat.niveaux[morceau]?.[niveau]
  if (avant?.sansAide && niveau !== 6) return etat
  if (avant?.sansAide && !sansAide) return etat
  return { ...etat, niveaux: { ...etat.niveaux, [morceau]: { ...etat.niveaux[morceau], [niveau]: { le, sansAide } } } }
}

export type Statut = 'à commencer' | 'en cours' | 'écrit' | 'acquis'

/** Acquis : niveaux 5 et 6 réussis sans aide, à deux jours différents. */
export function statut(etat: Etat, morceau: string): Statut {
  const n = etat.niveaux[morceau]
  if (!n || Object.keys(n).length === 0) return 'à commencer'
  if (!n[5]?.sansAide) return 'en cours'
  return n[6]?.sansAide && n[6].le !== n[5].le ? 'acquis' : 'écrit'
}

const intervalles = [1, 2, 4, 7, 14]

export function noterCarte(etat: Etat, id: string, sue: boolean, le = jour()): Etat {
  const boite = sue ? Math.min((etat.cartes[id]?.boite ?? -1) + 1, intervalles.length - 1) : 0
  const du = sue ? ajouterJours(le, intervalles[boite]) : le
  return { ...etat, cartes: { ...etat.cartes, [id]: { boite, du } } }
}

export function ajouterErreur(etat: Etat, e: Omit<Erreur, 'le' | 'resolue'>, le = jour()): Etat {
  return { ...etat, erreurs: [{ ...e, le, resolue: false }, ...etat.erreurs.filter((x) => x.id !== e.id)].slice(0, 300) }
}

export function resoudreErreur(etat: Etat, id: string): Etat {
  if (!etat.erreurs.some((e) => e.id === id && !e.resolue)) return etat
  return { ...etat, erreurs: etat.erreurs.map((e) => (e.id === id ? { ...e, resolue: true } : e)) }
}

/** Contrôle un fichier importé avant de remplacer la progression. */
export function lireImport(texte: string): Etat {
  let brut: unknown
  try {
    brut = JSON.parse(texte)
  } catch {
    throw new Error('Ce fichier n’est pas un JSON lisible.')
  }
  const o = brut as Partial<Etat> | null
  if (!o || typeof o !== 'object' || o.version !== 1) throw new Error('Ce fichier n’est pas un export de progression de ce site.')
  const vide = etatVide()
  for (const cle of Object.keys(vide) as (keyof Etat)[]) {
    if (cle === 'version' || cle === 'maj') continue
    const v = o[cle]
    if (v === undefined) continue
    if (typeof v !== 'object' || v === null || Array.isArray(v) !== Array.isArray(vide[cle])) throw new Error(`Le champ « ${cle} » est abîmé.`)
    Object.assign(vide, { [cle]: v })
  }
  return vide
}
