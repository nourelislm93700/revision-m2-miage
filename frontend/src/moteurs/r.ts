import type { WebR } from 'webr'
import type { Exercice } from '../contenu/schema.ts'
import banc from './banc.R?raw'
import type { ResultatPython } from './client.ts'
import tidy from './tidy.R?raw'

const DELAI = 10_000

/** Prépare R : verbes du cours, puis banc de test. Partagé avec les tests. */
export async function preparerR(r: WebR) {
  await r.init()
  await r.evalRVoid(tidy)
  await r.evalRVoid(banc)
  return r
}

export async function verifierDansR(r: WebR, code: string, ex: Pick<Exercice, 'solution' | 'verif'>): Promise<ResultatPython> {
  const t = ex.verif.tests ?? []
  const env = { code, solution: ex.solution, noms: t.map((x) => x.nom), appels: t.map((x) => x.appel), attendus: t.map((x) => x.attendu) }
  return JSON.parse(await r.evalRString('verifier(code, solution, noms, appels, attendus)', { env }))
}

let moteur: Promise<WebR> | undefined
let couper: ((e: Error) => void) | undefined

/** webR lance son propre worker : une boucle infinie ne bloque pas la page. */
const ouvrir = () =>
  (moteur ??= (async () => {
    const { WebR, ChannelType } = await import('webr')
    const r = new WebR({ baseUrl: new URL('./moteurs/webr/', document.baseURI).href, channelType: ChannelType.PostMessage, interactive: false })
    try {
      return await preparerR(r)
    } catch (e) {
      r.close()
      moteur = undefined
      throw new Error(`R n’a pas démarré : ${(e as Error).message}. Recharge la page.`)
    }
  })())

export const prechaufferR = () => void ouvrir().catch(() => {})

export async function verifierR(code: string, ex: Exercice): Promise<ResultatPython> {
  const r = await ouvrir()
  let minuterie: ReturnType<typeof setTimeout> | undefined
  const arret = new Promise<never>((_, non) => {
    couper = non
    minuterie = setTimeout(() => arreterR('Arrêté après 10 secondes. Une boucle ne se termine peut-être jamais.'), DELAI)
  })
  try {
    return await Promise.race([verifierDansR(r, code, ex), arret])
  } finally {
    clearTimeout(minuterie)
    couper = undefined
  }
}

export function arreterR(raison = 'Exécution arrêtée.') {
  void moteur?.then((r) => r.close()).catch(() => {})
  moteur = undefined
  couper?.(new Error(raison))
}
