import type { IdMatiere } from '../config.ts'
import type { Cours, Morceau, QuestionQuiz, Quiz, Td } from './schema.ts'

type Module = { default: unknown }
const td = import.meta.glob<Module>('../../../content/*/td-*.yaml', { eager: true })
const quiz = import.meta.glob<Module>('../../../content/*/quiz-*.yaml', { eager: true })
const cours = import.meta.glob<Module>('../../../content/*/cours-*.yaml', { eager: true })

export type AvecMatiere<T> = T & { matiere: IdMatiere }

function liste<T>(modules: Record<string, Module>): AvecMatiere<T>[] {
  return Object.entries(modules).map(([chemin, m]) => ({ ...(m.default as T), matiere: chemin.split('/').at(-2) as IdMatiere }))
}

export const tousTd = liste<Td>(td)
export const tousQuiz = liste<Quiz>(quiz)
export const tousCours = liste<Cours>(cours)

export interface MorceauSitue {
  morceau: Morceau
  td: AvecMatiere<Td>
}
export const tousMorceaux: MorceauSitue[] = tousTd.flatMap((t) => t.morceaux.map((morceau) => ({ morceau, td: t })))
export const toutesQuestions: (QuestionQuiz & { matiere: IdMatiere })[] = tousQuiz.flatMap((q) => q.questions.map((x) => ({ ...x, matiere: q.matiere })))
export const toutesCartes = tousQuiz.flatMap((q) => q.cartes.map((c) => ({ ...c, matiere: q.matiere })))
export const toutesSections = tousCours.flatMap((c) => c.sections.map((s) => ({ cle: `${c.id}/${s.id}`, section: s, cours: c })))

export const citer = (s: { fichier: string; page?: number | string; question?: string }) =>
  [s.fichier, s.page && `page ${s.page}`, s.question].filter(Boolean).join(', ')
