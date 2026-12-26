import { useSyncExternalStore } from 'react'

export type IdVoix = 'cj' | 'lucia'
export interface PrefsAudio {
  /** Effets sonores des quiz et des jeux. */
  sons: boolean
  /** Le personnage commente tes réponses à voix haute. */
  commentaires: boolean
  voix: IdVoix
}

const CLE = 'audio'
export const parDefaut: PrefsAudio = { sons: false, commentaires: false, voix: 'cj' }

/** Lit des préférences enregistrées. Une valeur absente ou abîmée reprend le choix par défaut. */
export function lirePrefs(texte: string | null): PrefsAudio {
  try {
    const p = JSON.parse(texte ?? 'null') as Partial<PrefsAudio> | null
    return { sons: p?.sons === true, commentaires: p?.commentaires === true, voix: p?.voix === 'lucia' ? 'lucia' : 'cj' }
  } catch {
    return parDefaut
  }
}

let courantes: PrefsAudio | undefined
const abonnes = new Set<() => void>()

export function prefsAudio(): PrefsAudio {
  if (!courantes) {
    try {
      courantes = lirePrefs(localStorage.getItem(CLE))
    } catch {
      courantes = parDefaut
    }
  }
  return courantes
}

export function changerAudio(p: Partial<PrefsAudio>) {
  courantes = { ...prefsAudio(), ...p }
  try {
    localStorage.setItem(CLE, JSON.stringify(courantes))
  } catch { /* préférence non gardée */ }
  abonnes.forEach((f) => f())
}

const abonner = (f: () => void) => {
  abonnes.add(f)
  return () => void abonnes.delete(f)
}
export const useAudio = () => useSyncExternalStore(abonner, prefsAudio)
