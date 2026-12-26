/** Dates des examens et plan de révision. Seul fichier à modifier si une date change. */
export type IdMatiere = 'analyse' | 'r' | 'tdm' | 'dl' | 'ssi' | 'llm' | 'ctaq' | 'rd2'

export interface Matiere {
  id: IdMatiere
  sigle: string
  nom: string
  /** Heure locale de Paris. null : date pas encore connue. */
  examen: string | null
  moment: string
  version: string
}

export const matieres: Matiere[] = [
  { id: 'analyse', sigle: 'AD', nom: 'Analyse de données (Sonia)', examen: '2027-01-04T09:00', moment: 'matin', version: 'v0.3' },
  { id: 'r', sigle: 'R', nom: 'R : tidyverse et statistique descriptive', examen: null, moment: '', version: 'v0.3' },
  { id: 'tdm', sigle: 'TDM', nom: 'Traitement de données massives', examen: '2027-01-05T09:00', moment: 'matin', version: 'v0.1' },
  { id: 'dl', sigle: 'DL', nom: 'Deep Learning', examen: '2027-01-05T14:00', moment: 'après-midi', version: 'v0.4' },
  { id: 'ssi', sigle: 'SSI', nom: 'Sécurité des systèmes informatiques', examen: '2027-01-18T10:40', moment: '10h40', version: 'v0.6' },
  { id: 'llm', sigle: 'LLM', nom: 'Ingénierie des données pour LLM', examen: '2027-01-18T13:30', moment: '13h30', version: 'v0.7' },
  { id: 'ctaq', sigle: 'CTAQ', nom: 'Contrats, tests et assurance qualité', examen: '2027-01-22T14:00', moment: '14h', version: 'v0.8' },
  { id: 'rd2', sigle: 'RD2', nom: 'Recherche et développement 2', examen: null, moment: '', version: 'v0.5' },
]

/** Jusqu'à cette date incluse, on révise les trois premières matières. */
export const finPhase1 = '2027-01-05'
export const phase1: IdMatiere[] = ['analyse', 'tdm', 'dl']

/** Durée d'une séance, en minutes. */
export const seance = { rappel: 15, notion: 25, code: 30, quiz: 15 }
