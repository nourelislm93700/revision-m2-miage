import type { Verification } from '../contenu/schema.ts'
import type { Tableau } from './jeux-sql.ts'

export interface Verdict {
  juste: boolean
  message: string
}

type Cellule = string | number | null
const normaliser = (v: Cellule) => (typeof v === 'number' ? (Math.round((v + 1e-9) * 100) / 100).toString() : v === null ? '∅' : `"${v}"`)
const cle = (l: Cellule[]) => l.map(normaliser).join('|')

function permutations(n: number): number[][] {
  if (n === 0) return [[]]
  return permutations(n - 1).flatMap((p) => Array.from({ length: n }, (_, i) => [...p.slice(0, i), n - 1, ...p.slice(i)]))
}

const pluriel = (n: number, mot: string) => `${n.toLocaleString('fr-FR')} ${mot}${n > 1 ? 's' : ''}`

/**
 * Compare deux résultats sans imposer la forme de la requête : noms de colonnes libres,
 * colonnes dans un autre ordre acceptées, arrondi libre au-delà de deux décimales.
 */
export function comparer(obtenu: Tableau, attendu: Tableau, verif: Verification): Verdict {
  const faux = (message: string): Verdict => ({ juste: false, message })
  const n = attendu.colonnes.length
  if (obtenu.colonnes.length !== n) {
    return faux(`Ta requête renvoie ${pluriel(obtenu.colonnes.length, 'colonne')}, on en attend ${n} : ${attendu.colonnes.join(', ')}.`)
  }
  if (verif.echantillon !== undefined) {
    if (obtenu.lignes.length !== verif.echantillon) return faux(`${pluriel(obtenu.lignes.length, 'ligne')} au lieu de ${verif.echantillon}. Utilise LIMIT.`)
    const connues = new Set(attendu.lignes.map(cle))
    const vues = new Set(obtenu.lignes.map(cle))
    const ok = vues.size === verif.echantillon && [...vues].every((l) => connues.has(l))
    return ok ? { juste: true, message: 'Résultat exact.' } : faux('Certaines lignes ne viennent pas de la table demandée.')
  }
  if (obtenu.lignes.length !== attendu.lignes.length) {
    const ecart = obtenu.lignes.length - attendu.lignes.length
    const piste = ecart > 0 ? 'Il manque peut-être un filtre, un GROUP BY, un DISTINCT ou une condition de jointure.' : 'Un filtre est peut-être trop strict, ou un LIMIT est en trop.'
    return faux(`${pluriel(obtenu.lignes.length, 'ligne')} au lieu de ${attendu.lignes.length.toLocaleString('fr-FR')}. ${piste}`)
  }

  const triees = attendu.lignes.map(cle).sort()
  const ordres = n <= 5 ? permutations(n).sort((a, b) => Number(b.every((x, i) => x === i)) - Number(a.every((x, i) => x === i))) : [Array.from({ length: n }, (_, i) => i)]
  let bonOrdre: number[] | undefined
  for (const p of ordres) {
    const l = obtenu.lignes.map((x) => cle(p.map((i) => x[i]))).sort()
    if (l.every((x, i) => x === triees[i])) {
      bonOrdre = p
      break
    }
  }
  if (!bonOrdre) {
    const colonnes = attendu.colonnes.filter((_, c) => {
      const a = obtenu.lignes.map((l) => normaliser(l[c])).sort()
      const b = attendu.lignes.map((l) => normaliser(l[c])).sort()
      return a.some((x, i) => x !== b[i])
    })
    return faux(
      colonnes.length
        ? `Le nombre de lignes est bon, mais les valeurs de « ${colonnes.join(' », « ')} » diffèrent. Vérifie le calcul, ou garde au moins deux décimales.`
        : 'Chaque colonne contient les bonnes valeurs, mais elles sont mal associées. Vérifie la condition de jointure.',
    )
  }
  if (verif.ordre) {
    const p = bonOrdre
    const suite = (l: Cellule[][], pos: (c: number) => number) => l.map((x) => cle(verif.ordre!.map((c) => x[pos(c)])))
    const a = suite(obtenu.lignes, (c) => p[c])
    const b = suite(attendu.lignes, (c) => c)
    if (a.some((x, i) => x !== b[i])) return faux('Les lignes sont bonnes, mais pas dans l’ordre demandé. Vérifie ORDER BY, et DESC pour un tri décroissant.')
  }
  return { juste: true, message: 'Résultat exact.' }
}

/** Traduit les erreurs de SQLite et propose une piste. */
export function expliquerErreurSql(message: string): string {
  const regles: [RegExp, (m: RegExpMatchArray) => string][] = [
    [/no such column: (\S+)/, (m) => `La colonne « ${m[1]} » n’existe pas. Vérifie son nom, son alias, et la table dans FROM ou JOIN.`],
    [/no such table: (\S+)/, (m) => `La table « ${m[1]} » n’existe pas. Regarde la liste des tables.`],
    [/table (\S+) already exists/, (m) => `« ${m[1]} » existe déjà. Écris CREATE OR REPLACE TABLE pour la remplacer.`],
    [/no such function: (\S+)/, (m) => `La fonction « ${m[1]} » n’existe pas ici. Vérifie son nom.`],
    [/ambiguous column name: (\S+)/, (m) => `« ${m[1]} » existe dans plusieurs tables. Préfixe-la, par exemple m.${m[1]}.`],
    [/misuse of aggregate/, () => 'Une fonction d’agrégation est mal placée. Dans WHERE, elle est interdite : filtre les groupes avec HAVING.'],
    [/near "(\S+)": syntax error/, (m) => `Erreur de syntaxe près de « ${m[1]} ». Regarde juste avant ce mot : virgule en trop, clause dans le mauvais ordre ?`],
    [/incomplete input/, () => 'La requête n’est pas terminée : parenthèse ou guillemet non fermé ?'],
    [/a GROUP BY clause is required before HAVING/i, () => 'HAVING filtre des groupes : il faut un GROUP BY avant.'],
    [/UNIQUE constraint failed/, () => 'Cette clé primaire existe déjà.'],
    [/FOREIGN KEY constraint failed/, () => 'La clé étrangère vise une ligne qui n’existe pas.'],
    [/NOT NULL constraint failed: (\S+)/, (m) => `« ${m[1]} » est obligatoire (NOT NULL).`],
  ]
  for (const [re, f] of regles) {
    const m = message.match(re)
    if (m) return f(m)
  }
  return message
}
