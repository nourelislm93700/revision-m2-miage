import { prefsAudio } from './preferences.ts'

export type Son = 'juste' | 'faux' | 'serie' | 'tic' | 'mission'

/** Sons originaux, calculés par le navigateur : [fréquence en Hz, début en s, durée en s]. */
type Note = [number, number, number]
const partitions: Record<Son, { onde: OscillatorType; volume: number; notes: Note[] }> = {
  juste: { onde: 'triangle', volume: 0.16, notes: [[523, 0, 0.12], [784, 0.09, 0.22]] },
  faux: { onde: 'sine', volume: 0.2, notes: [[196, 0, 0.16], [147, 0.13, 0.28]] },
  serie: { onde: 'triangle', volume: 0.15, notes: [[523, 0, 0.1], [659, 0.07, 0.1], [784, 0.14, 0.1], [1047, 0.21, 0.28]] },
  tic: { onde: 'square', volume: 0.04, notes: [[880, 0, 0.04]] },
  mission: { onde: 'triangle', volume: 0.16, notes: [[392, 0, 0.18], [523, 0.16, 0.18], [659, 0.32, 0.18], [784, 0.48, 0.6], [523, 0.48, 0.6]] },
}

let contexte: AudioContext | undefined

/** Joue un son si l'étudiant les a activés. Ne lève jamais d'erreur : le son est un plus. */
export function jouer(son: Son) {
  if (!prefsAudio().sons || typeof AudioContext === 'undefined') return
  try {
    contexte ??= new AudioContext()
    void contexte.resume()
    const { onde, volume, notes } = partitions[son]
    const t0 = contexte.currentTime + 0.01
    for (const [hz, debut, duree] of notes) {
      const o = contexte.createOscillator()
      const g = contexte.createGain()
      o.type = onde
      o.frequency.value = hz
      g.gain.setValueAtTime(0.0001, t0 + debut)
      g.gain.exponentialRampToValueAtTime(volume, t0 + debut + 0.01)
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + debut + duree)
      o.connect(g).connect(contexte.destination)
      o.start(t0 + debut)
      o.stop(t0 + debut + duree + 0.02)
    }
  } catch { /* pas de sortie audio */ }
}
