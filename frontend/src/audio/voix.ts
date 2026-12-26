import { prefsAudio, type IdVoix } from './preferences.ts'
import { jouer } from './sons.ts'

/**
 * Voix de synthèse du navigateur, réglées pour chaque personnage.
 * Ce ne sont ni les voix des acteurs, ni des répliques des jeux.
 */
interface Personnage {
  nom: string
  hauteur: number
  debit: number
  /** Voix françaises courantes sous Windows, macOS, Android et Chrome, du genre voulu. */
  prefere: RegExp
  evite: RegExp
  repliques: Record<'juste' | 'faux' | 'mission', string[]>
}

const homme = /\b(henri|paul|claude|thomas|nicolas|daniel|jacques|r[ée]my|antoine|fabrice|gerard|jean|male|homme)\b/i
const femme = /\b(denise|hortense|julie|eloise|éloise|am[ée]lie|audrey|aur[ée]lie|marie|virginie|vivienne|c[ée]line|sylvie|caroline|female|femme)\b/i

export const personnages: Record<IdVoix, Personnage> = {
  cj: {
    nom: 'CJ', hauteur: 0.75, debit: 0.95, prefere: homme, evite: femme,
    repliques: {
      juste: ['Bien joué, le quartier est fier.', 'Propre. On continue.', 'Voilà, ça c’est du travail.'],
      faux: ['Pas grave, on se relève.', 'Relis ça tranquille, on y retourne.', 'Raté, mais la famille ne lâche pas.'],
      mission: ['Mission réussie. On rentre à la maison.', 'C’est plié. Respect.'],
    },
  },
  lucia: {
    nom: 'Lucia', hauteur: 1.1, debit: 1.08, prefere: femme, evite: homme,
    repliques: {
      juste: ['Exact. On reste sur le plan.', 'Bien vu. Suivante.', 'C’est ça. Ne ralentis pas.'],
      faux: ['Non. Lis l’explication, puis on repart.', 'On corrige et on avance.', 'Mauvaise piste. On change de route.'],
      mission: ['Mission réussie. Le plan a marché.', 'C’est fait. À la suivante.'],
    },
  },
}

export const voixPossible = () => typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined'

/** Choisit la meilleure voix française pour un personnage : bon genre, sinon neutre, sinon la première. */
export function choisirVoix<V extends { name: string; lang: string }>(voix: readonly V[], id: IdVoix): V | undefined {
  const fr = voix.filter((v) => /^fr([-_]|$)/i.test(v.lang)).sort((a, b) => Number(/^fr[-_]FR/i.test(b.lang)) - Number(/^fr[-_]FR/i.test(a.lang)))
  const p = personnages[id]
  return fr.find((v) => p.prefere.test(v.name)) ?? fr.find((v) => !p.evite.test(v.name)) ?? fr[0]
}

/** Transforme du Markdown en texte à dire : les blocs de code et les tableaux ne se lisent pas à voix haute. */
export function texteOral(md: string): string {
  return md
    .replace(/```[\s\S]*?(```|$)/g, '\nLe code est à l’écran.\n')
    .replace(/(^\s*\|.*(\n|$))+/gm, '\nLe tableau est à l’écran.\n')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/^\s*(#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
    .replace(/\*\*|__|`/g, '')
    .replace(/(^|\s)\*(\S[^*]*)\*/g, '$1$2')
    .split(/\n+/).map((l) => l.trim()).filter(Boolean)
    .map((l) => (/[.!?…:;]$/.test(l) ? l : `${l}.`))
    .join(' ')
}

/** Découpe en morceaux courts : certains navigateurs coupent une lecture trop longue. */
export function decouper(texte: string, max = 200): string[] {
  const r: string[] = []
  for (const mot of texte.split(/\s+/).filter(Boolean)) {
    const d = r.length - 1
    if (d >= 0 && r[d].length + mot.length < max && !(/[.!?…]$/.test(r[d]) && r[d].length > max / 2)) r[d] += ` ${mot}`
    else r.push(mot)
  }
  return r
}

let lecture = 0
let finCourante: (() => void) | undefined

export function taire() {
  lecture++
  const f = finCourante
  finCourante = undefined
  if (voixPossible()) speechSynthesis.cancel()
  f?.()
}

/** Dit un texte avec la voix choisie. `fin` est appelée une seule fois, à la fin ou à l'arrêt. */
export function parler(md: string, fin?: () => void) {
  taire()
  if (!voixPossible()) return void fin?.()
  const id = prefsAudio().voix
  const morceaux = decouper(texteOral(md))
  if (!morceaux.length) return void fin?.()
  const numero = lecture
  finCourante = fin
  const terminer = () => {
    if (numero !== lecture) return
    finCourante = undefined
    fin?.()
  }
  const voix = choisirVoix(speechSynthesis.getVoices(), id)
  morceaux.forEach((m, i) => {
    const u = new SpeechSynthesisUtterance(m)
    u.lang = voix?.lang ?? 'fr-FR'
    if (voix) u.voice = voix
    u.pitch = personnages[id].hauteur
    u.rate = personnages[id].debit
    u.onerror = terminer
    if (i === morceaux.length - 1) u.onend = terminer
    speechSynthesis.speak(u)
  })
}

let tour = 0
/** Réaction à une réponse : un son, puis une phrase du personnage, selon les réglages. */
export function reagir(quoi: 'juste' | 'faux' | 'mission', serie = 0) {
  jouer(quoi === 'juste' && serie >= 3 ? 'serie' : quoi)
  const { commentaires, voix } = prefsAudio()
  if (!commentaires) return
  const r = personnages[voix].repliques[quoi]
  parler(r[tour++ % r.length])
}
