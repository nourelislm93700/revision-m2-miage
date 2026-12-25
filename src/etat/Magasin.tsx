import { openDB } from 'idb'
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { etatVide, type Etat } from './progression.ts'

const base = () => openDB('revision-m2-miage', 1, { upgrade: (db) => void db.createObjectStore('etat') })

interface Magasin {
  etat: Etat
  changer: (f: (e: Etat) => Etat) => void
  /** Vrai si le navigateur refuse l'enregistrement local. */
  nonEnregistre: boolean
}

const Contexte = createContext<Magasin | null>(null)

export function FournisseurEtat({ children }: { children: ReactNode }) {
  const [etat, setEtat] = useState<Etat | null>(null)
  const [nonEnregistre, setNonEnregistre] = useState(false)
  const file = useRef(Promise.resolve())

  useEffect(() => {
    base()
      .then((db) => db.get('etat', 'courant'))
      .then((e) => setEtat({ ...etatVide(), ...(e as Etat | undefined) }))
      .catch(() => {
        setNonEnregistre(true)
        setEtat(etatVide())
      })
  }, [])

  // Chaque changement est écrit dans l'ordre, sans délai : un rechargement ne perd rien.
  useEffect(() => {
    if (!etat) return
    file.current = file.current
      .then(async () => void (await (await base()).put('etat', etat, 'courant')))
      .catch(() => setNonEnregistre(true))
  }, [etat])

  const changer = useCallback((f: (e: Etat) => Etat) => setEtat((e) => (e ? f(e) : e)), [])
  if (!etat) return null
  return <Contexte value={{ etat, changer, nonEnregistre }}>{children}</Contexte>
}

export function useMagasin(): Magasin {
  const m = useContext(Contexte)
  if (!m) throw new Error('useMagasin doit être utilisé dans FournisseurEtat')
  return m
}
