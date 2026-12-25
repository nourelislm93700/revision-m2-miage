import type { Etat } from './progression.ts'

const url = () => new URL('./api/progression', document.baseURI).href

/** L'API est facultative : sans elle, le site garde tout dans le navigateur. */
export async function lireDistant(): Promise<{ disponible: boolean; etat: Etat | null }> {
  // Proposée seulement par la version Docker (voir VITE_API dans frontend/Dockerfile).
  if (!import.meta.env.VITE_API) return { disponible: false, etat: null }
  try {
    const r = await fetch(url(), { signal: AbortSignal.timeout(2500), cache: 'no-store' })
    if (!r.ok) return { disponible: false, etat: null }
    return { disponible: true, etat: (await r.json()) as Etat | null }
  } catch {
    return { disponible: false, etat: null }
  }
}

export async function envoyer(etat: Etat): Promise<'ok' | 'conflit' | 'panne'> {
  try {
    const r = await fetch(url(), { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(etat), signal: AbortSignal.timeout(5000) })
    return r.ok ? 'ok' : r.status === 409 ? 'conflit' : 'panne'
  } catch {
    return 'panne'
  }
}
