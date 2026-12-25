import { openDB } from 'idb'
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { envoyer, lireDistant } from './api.ts'
import { etatVide, type Etat } from './progression.ts'

let connexion: ReturnType<typeof ouvrir> | undefined
const ouvrir = () => openDB('revision-m2-miage', 1, { upgrade: (db) => void db.createObjectStore('etat') })

/** Une seule connexion, gardée ouverte : l'écriture part tout de suite. */
const base = () => (connexion ??= ouvrir())

/**
 * Copie synchrone du dernier état. IndexedDB écrit un peu après l'affichage : sans cette copie,
 * recharger la page juste après une réussite pouvait la faire perdre.
 */
const CLE = 'revision-m2-miage'
function lireCopie(): Etat | undefined {
  try {
    return JSON.parse(localStorage.getItem(CLE) ?? 'null') ?? undefined
  } catch {
    return undefined
  }
}
function copier(etat: Etat) {
  try {
    localStorage.setItem(CLE, JSON.stringify(etat))
  } catch {
    // Stockage plein ou interdit : IndexedDB prend le relais.
  }
}

export type Sauvegarde = 'navigateur' | 'navigateur et API' | 'impossible' | 'dépassée'

interface Magasin {
  etat: Etat
  changer: (f: (e: Etat) => Etat) => void
  sauvegarde: Sauvegarde
}

const Contexte = createContext<Magasin | null>(null)

export function FournisseurEtat({ children }: { children: ReactNode }) {
  const [etat, setEtat] = useState<Etat | null>(null)
  const [sauvegarde, setSauvegarde] = useState<Sauvegarde>('navigateur')
  const file = useRef(Promise.resolve())
  const api = useRef(false)

  // Au démarrage, la version la plus récente gagne : celle du navigateur ou celle de l'API.
  useEffect(() => {
    void (async () => {
      const [local, distant] = await Promise.all([
        base().then((db) => db.get('etat', 'courant') as Promise<Etat | undefined>).catch(() => {
          setSauvegarde('impossible')
          return undefined
        }),
        lireDistant(),
      ])
      api.current = distant.disponible
      if (distant.disponible) setSauvegarde('navigateur et API')
      const recent = [local, lireCopie(), distant.etat].reduce((a, b) => ((b?.maj ?? 0) > (a?.maj ?? 0) ? b : a), undefined)
      setEtat({ ...etatVide(), ...recent })
    })()
  }, [])

  // Avant l'affichage : ce que l'étudiante voit à l'écran est déjà enregistré.
  useLayoutEffect(() => {
    if (etat?.maj) copier(etat)
  }, [etat])

  useEffect(() => {
    if (!etat?.maj) return
    file.current = file.current
      .then(async () => void (await (await base()).put('etat', etat, 'courant')))
      .catch(() => setSauvegarde('impossible'))
    if (!api.current) return
    const attente = setTimeout(async () => {
      const r = await envoyer(etat)
      setSauvegarde(r === 'ok' ? 'navigateur et API' : r === 'conflit' ? 'dépassée' : 'navigateur')
    }, 800)
    return () => clearTimeout(attente)
  }, [etat])

  const changer = useCallback((f: (e: Etat) => Etat) => {
    setEtat((e) => {
      if (!e) return e
      const suivant = f(e)
      return suivant === e ? e : { ...suivant, maj: Date.now() }
    })
  }, [])

  if (!etat) return null
  return <Contexte value={{ etat, changer, sauvegarde }}>{children}</Contexte>
}

export function useMagasin(): Magasin {
  const m = useContext(Contexte)
  if (!m) throw new Error('useMagasin doit être utilisé dans FournisseurEtat')
  return m
}
