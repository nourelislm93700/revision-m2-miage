import { useSyncExternalStore } from 'react'

const lire = () => location.hash.replace(/^#\/?/, '')

/** Adresse courante découpée : #/td/tdm/tp1-sql devient ['td', 'tdm', 'tp1-sql']. */
export function useRoute(): string[] {
  const h = useSyncExternalStore((f) => {
    addEventListener('hashchange', f)
    return () => removeEventListener('hashchange', f)
  }, lire)
  return h.split('/').filter(Boolean).map(decodeURIComponent)
}

export const aller = (chemin: string) => {
  location.hash = chemin
}
