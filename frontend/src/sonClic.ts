// Petit son de clic pour la navigation, synthétisé par le navigateur.
// Aucun fichier audio, aucun appel réseau, pas de voix. Le son est un simple
// retour de navigation, que l'étudiant peut couper dans Réglages.

const CLE = 'son-clic'

/** Les sons de navigation sont actifs par défaut ; une valeur « off » les coupe. */
export function clicActif(): boolean {
  try {
    return localStorage.getItem(CLE) !== 'off'
  } catch {
    return true
  }
}

export function reglerClic(actif: boolean): void {
  try {
    localStorage.setItem(CLE, actif ? 'on' : 'off')
  } catch { /* préférence non gardée (navigation privée) */ }
}

let contexte: AudioContext | undefined

/** Joue un bref clic si l'étudiant l'a laissé actif. Ne lève jamais d'erreur : le son est un plus. */
export function clic(): void {
  if (!clicActif() || typeof AudioContext === 'undefined') return
  try {
    contexte ??= new AudioContext()
    void contexte.resume()
    const t0 = contexte.currentTime + 0.005
    const o = contexte.createOscillator()
    const g = contexte.createGain()
    o.type = 'square'
    o.frequency.value = 880
    g.gain.setValueAtTime(0.0001, t0)
    g.gain.exponentialRampToValueAtTime(0.05, t0 + 0.008)
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.05)
    o.connect(g).connect(contexte.destination)
    o.start(t0)
    o.stop(t0 + 0.07)
  } catch { /* pas de sortie audio disponible */ }
}
