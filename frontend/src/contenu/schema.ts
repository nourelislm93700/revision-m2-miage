import { z } from 'zod'

export const etiquettes = [
  'Corrigé du professeur',
  'Correction générée',
  'Entraînement créé',
  'Complément hors cours',
] as const

const source = z.strictObject({
  fichier: z.string().min(3),
  page: z.union([z.number().int().positive(), z.string()]).optional(),
  question: z.string().optional(),
})

const langage = z.enum(['sql', 'python', 'r', 'mongo'])

/** Vérification d'un code : comparaison de résultats en SQL, assertions en Python. */
const verification = z.strictObject({
  /** Colonnes (à partir de 0) dont l'ordre est imposé par l'énoncé. */
  ordre: z.array(z.number().int()).optional(),
  /** Pour « les 10 premiers » sans tri : accepte tout échantillon de cette taille. */
  echantillon: z.number().int().optional(),
  /** Tests Python, R et MongoDB : `appel` est évalué puis comparé à `attendu`. En MongoDB, « _ » est le résultat du code et « = » celui de la solution. */
  tests: z
    .array(z.strictObject({ nom: z.string(), appel: z.string(), attendu: z.string() }))
    .optional(),
})

const ligne = z.strictObject({
  /** Numéros des lignes du code, à partir de 1. */
  l: z.union([z.number().int(), z.tuple([z.number().int(), z.number().int()])]),
  fait: z.string(),
  pourquoi: z.string(),
  sans: z.string(),
  apres: z.string(),
})

const exercice = z.strictObject({
  consigne: z.string(),
  jeu: z.string(),
  depart: z.string().default(''),
  solution: z.string(),
  /** SQL seulement : requête ajoutée après le code pour observer son effet (CREATE, INSERT). */
  controle: z.string().optional(),
  verif: verification,
})

export const morceau = z.strictObject({
  id: z.string(),
  titre: z.string(),
  langage,
  source,
  etiquette: z.enum(etiquettes),
  ecrire: exercice.extend({ indices: z.array(z.string()).length(3) }),
  lignes: z.array(ligne).min(1),
  predire: z.strictObject({
    question: z.string(),
    code: z.string().optional(),
    choix: z.array(z.strictObject({ texte: z.string(), juste: z.boolean(), pourquoi: z.string() })).min(3),
  }),
  /** Trois passages : mots à cacher dans la solution, du plus facile au plus large. */
  trous: z.array(z.array(z.string()).min(1)).length(3),
  refaire: exercice,
  pieges: z.array(z.strictObject({ si: z.string(), alors: z.string() })).default([]),
})

const question = z.strictObject({
  num: z.string(),
  enonce: z.string(),
  source: source.optional(),
  /** Question de code : exécutée et vérifiée. */
  code: exercice.optional(),
  /** Question rédigée : la réponse apparaît après celle de l'étudiant. */
  reponse: z.string().optional(),
  note: z.string().optional(),
  morceau: z.string().optional(),
})

export const td = z.strictObject({
  id: z.string(),
  titre: z.string(),
  langage,
  source,
  etiquette: z.enum(etiquettes),
  but: z.string(),
  revoir: z.array(z.strictObject({ texte: z.string(), lien: z.string().optional() })),
  execution: z.string(),
  jeux: z.string(),
  parties: z.array(z.strictObject({ titre: z.string(), intro: z.string().optional(), questions: z.array(question).min(1) })),
  morceaux: z.array(morceau).min(3).max(8),
  squelettes: z.array(z.strictObject({ titre: z.string(), code: z.string() })).default([]),
})

const choix = z.strictObject({ texte: z.string(), juste: z.boolean(), pourquoi: z.string().optional() })
const base = { id: z.string(), titre: z.string().optional(), enonce: z.string(), code: z.string().optional(), aRetenir: z.string(), source }

export const questionQuiz = z.discriminatedUnion('type', [
  z.strictObject({ ...base, type: z.literal('unique'), choix: z.array(choix).min(2) }),
  z.strictObject({ ...base, type: z.literal('multiple'), choix: z.array(choix).min(2) }),
  z.strictObject({ ...base, type: z.literal('ordre'), etapes: z.array(z.string()).min(3) }),
  z.strictObject({
    ...base,
    type: z.literal('associer'),
    options: z.array(z.string()).min(2),
    paires: z.array(z.strictObject({ gauche: z.string(), droite: z.string() })).min(2),
  }),
])

export const quiz = z.strictObject({
  id: z.string(),
  titre: z.string(),
  source,
  etiquette: z.enum(etiquettes).default('Entraînement créé'),
  questions: z.array(questionQuiz).min(1),
  cartes: z.array(z.strictObject({ id: z.string(), recto: z.string(), verso: z.string(), source })).default([]),
})

export const cours = z.strictObject({
  id: z.string(),
  titre: z.string(),
  source,
  resume: z.string(),
  sections: z.array(
    z.strictObject({
      id: z.string(),
      titre: z.string(),
      pages: z.string(),
      texte: z.string(),
      schema: z.enum(['wordcount', 'dag']).optional(),
      verifier: z.strictObject({ question: z.string(), reponse: z.string() }).optional(),
    }),
  ),
})

export type Morceau = z.infer<typeof morceau>
export type Exercice = z.infer<typeof exercice>
export type Verification = z.infer<typeof verification>
export type Td = z.infer<typeof td>
export type QuestionTd = Td['parties'][number]['questions'][number]
export type Quiz = z.infer<typeof quiz>
export type QuestionQuiz = z.infer<typeof questionQuiz>
export type Cours = z.infer<typeof cours>
export type Source = z.infer<typeof source>
export type Langage = z.infer<typeof langage>

/** Le nom du fichier indique son type : td-*.yaml, quiz-*.yaml ou cours-*.yaml. */
export function validerFichier(chemin: string, donnees: unknown) {
  const nom = chemin.split(/[\\/]/).pop() ?? ''
  const schemas = { 'td-': td, 'quiz-': quiz, 'cours-': cours }
  const entree = Object.entries(schemas).find(([prefixe]) => nom.startsWith(prefixe))
  if (!entree) throw new Error(`${nom} : préfixe inconnu (td-, quiz- ou cours-)`)
  const resultat = entree[1].safeParse(donnees)
  if (!resultat.success) throw new Error(`${nom} invalide :\n${z.prettifyError(resultat.error)}`)
  return resultat.data
}
