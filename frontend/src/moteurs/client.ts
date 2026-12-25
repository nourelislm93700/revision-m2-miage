import type { Exercice, Langage } from '../contenu/schema.ts'
import type { ResultatSql } from './banc-sql.ts'
import { arreterR, prechaufferR, verifierR } from './r.ts'

export interface ErreurPython {
  type: string
  message: string
  ligne: number | null
  conseil: string
}

export interface Job {
  action: string
  stages: number
  taches: number
}

export interface ResultatPython {
  tests: { nom: string; attendu: string; obtenu: string | null; juste: boolean; erreur: ErreurPython | null; indice?: string }[]
  erreur: ErreurPython | null
  sortie: string
  jobs: Job[]
  paires: number
}

export interface ResultatCellule {
  sortie: string
  erreur: ErreurPython | null
  jobs: Job[]
}

/** Délai d'exécution, compté une fois le moteur chargé. */
const DELAI = 10_000

/**
 * Un worker par langage. Le code de l'étudiant ne tourne jamais dans la page :
 * une boucle infinie est arrêtée en détruisant le worker.
 */
class Moteur {
  private worker: Worker | null = null
  private attente = new Map<number, { ok: (v: unknown) => void; non: (e: Error) => void; minuterie?: ReturnType<typeof setTimeout> }>()
  private suivant = 0
  private readonly creer: () => Worker

  constructor(creer: () => Worker) {
    this.creer = creer
  }

  private ouvrir(): Worker {
    if (this.worker) return this.worker
    const w = this.creer()
    w.onmessage = ({ data }) => {
      const a = this.attente.get(data.id)
      if (!a) return
      if (data.pret) {
        a.minuterie = setTimeout(() => this.arreter('Arrêté après 10 secondes. Une boucle ne se termine peut-être jamais.'), DELAI)
        return
      }
      clearTimeout(a.minuterie)
      this.attente.delete(data.id)
      if ('panne' in data) a.non(new Error(data.panne))
      else a.ok(data.valeur)
    }
    w.onerror = (e) => this.arreter(`Le moteur n’a pas démarré : ${e.message || 'fichier introuvable'}. Recharge la page.`)
    this.worker = w
    return w
  }

  demander<T>(message: object): Promise<T> {
    const id = this.suivant++
    return new Promise<T>((ok, non) => {
      this.attente.set(id, { ok: ok as (v: unknown) => void, non })
      this.ouvrir().postMessage({ ...message, id, base: new URL('./', document.baseURI).href })
    })
  }

  arreter(raison = 'Exécution arrêtée.') {
    this.worker?.terminate()
    this.worker = null
    for (const a of this.attente.values()) {
      clearTimeout(a.minuterie)
      a.non(new Error(raison))
    }
    this.attente.clear()
  }
}

const moteurs: Record<'sql' | 'python' | 'mongo', Moteur> = {
  sql: new Moteur(() => new Worker(new URL('./sql.worker.ts', import.meta.url), { type: 'module' })),
  mongo: new Moteur(() => new Worker(new URL('./mongo.worker.ts', import.meta.url), { type: 'module' })),
  python: new Moteur(() => new Worker(new URL('./python.worker.ts', import.meta.url), { type: 'module' })),
}
/** Moteur séparé : arrêter un atelier ne vide pas le notebook. */
const carnet = new Moteur(() => new Worker(new URL('./python.worker.ts', import.meta.url), { type: 'module' }))

export const verifierSql = (code: string, ex: Exercice) =>
  moteurs.sql.demander<ResultatSql>({ code, ex: { jeu: ex.jeu, solution: ex.solution, verif: ex.verif, controle: ex.controle } })
export const executerSql = (code: string, jeu: string) => moteurs.sql.demander<ResultatSql>({ code, jeu })
const verifierPython = (code: string, ex: Exercice) =>
  moteurs.python.demander<ResultatPython>({ action: 'verifier', jeu: ex.jeu, code, solution: ex.solution, tests: ex.verif.tests ?? [] })
export const verifierCode = (langage: Langage, code: string, ex: Exercice) => 
  langage === 'r' ? verifierR(code, ex) : langage === 'mongo' ? moteurs.mongo.demander<ResultatPython>({ code, ex: { jeu: ex.jeu, solution: ex.solution, verif: ex.verif } }) : verifierPython(code, ex)
export function prechauffer(langage: Langage, jeu: string) {
  if (langage === 'r') prechaufferR()
  if (langage === 'python') void moteurs.python.demander({ action: 'prechauffer', jeu }).catch(() => {})
}
export const arreter = (l: Langage) => (l === 'r' ? arreterR() : moteurs[l].arreter())

export const executerCellule = (code: string) => carnet.demander<ResultatCellule>({ action: 'cellule', code })
export const reinitialiserCarnet = () => carnet.demander<null>({ action: 'reinitialiser' })
export const arreterCarnet = () => carnet.arreter('Exécution arrêtée. Les variables ont été effacées : relance les cellules depuis le début.')
