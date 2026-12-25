import type { Database, SqlJsStatic } from 'sql.js'
import type { Exercice } from '../contenu/schema.ts'
import { comparer, expliquerErreurSql, type Verdict } from './comparer.ts'
import { executerDialecte, installer } from './dialecte.ts'
import { graines, jeuxSql, remplir, type Tableau } from './jeux-sql.ts'

export interface ResultatSql {
  tableau: (Tableau & { total: number }) | null
  erreur: string | null
  verdict: Verdict | null
}

const bases = new Map<string, Uint8Array>()

function ouvrir(SQL: SqlJsStatic, jeu: string, graine: number): Database {
  const id = `${jeu}:${graine}`
  let octets = bases.get(id)
  if (!octets) {
    const db = new SQL.Database()
    remplir(db, jeu, graine)
    octets = db.export()
    db.close()
    bases.set(id, octets)
  }
  const db = new SQL.Database(octets)
  db.run('PRAGMA foreign_keys = ON')
  if (jeuxSql[jeu].dialecte) installer(db)
  return db
}

/** Résultat de la dernière instruction qui renvoie des lignes. */
export function executer(db: Database, code: string, jeu?: string): Tableau {
  const dialecte = jeu && jeuxSql[jeu].dialecte
  if (dialecte) return executerDialecte(db, code, dialecte)
  let dernier: Tableau = { colonnes: [], lignes: [] }
  for (const st of db.iterateStatements(code)) {
    const lignes: Tableau['lignes'] = []
    while (st.step()) lignes.push(st.get() as Tableau['lignes'][number])
    const colonnes = st.getColumnNames()
    if (colonnes.length) dernier = { colonnes, lignes }
  }
  return dernier
}

/** Exécute le code sur le jeu affiché, puis le vérifie aussi sur un second jeu. */
export function verifierSql(SQL: SqlJsStatic, code: string, ex?: Pick<Exercice, 'jeu' | 'solution' | 'verif' | 'controle'>, jeu = 'movielens'): ResultatSql {
  const r: ResultatSql = { tableau: null, erreur: null, verdict: null }
  const complet = (c: string) => (ex?.controle ? `${c.trim().replace(/;$/, '')};\n${ex.controle}` : c)
  for (const [i, graine] of graines.entries()) {
    const db = ouvrir(SQL, ex?.jeu ?? jeu, graine)
    const ref = ex && ouvrir(SQL, ex.jeu, graine)
    try {
      let t: Tableau
      try {
        t = executer(db, complet(code), ex?.jeu ?? jeu)
      } catch (e) {
        r.erreur = expliquerErreurSql((e as Error).message)
        return r
      }
      if (i === 0) r.tableau = { colonnes: t.colonnes, lignes: t.lignes.slice(0, 100), total: t.lignes.length }
      if (!ex || !ref) return r
      if (!t.colonnes.length) {
        r.verdict = { juste: false, message: 'Ta requête ne renvoie aucun tableau. Écris un SELECT.' }
        return r
      }
      // Un échantillon libre se compare à la table entière.
      const solution = ex.verif.echantillon === undefined ? ex.solution : ex.solution.replace(/LIMIT\s+\d+/i, '')
      const v = comparer(t, executer(ref, complet(solution), ex.jeu), ex.verif)
      if (ex.controle) v.message = v.message.replace('Un filtre est peut-être trop strict, ou un LIMIT est en trop.', 'Ce sont les lignes de la table après ton code. Une insertion ou une étape manque peut-être.')
      r.verdict = v.juste || i === 0 ? v : { juste: false, message: 'Juste sur ces données, mais faux sur un second jeu. Une valeur est peut-être écrite en dur.' }
      if (!v.juste) return r
    } finally {
      db.close()
      ref?.close()
    }
  }
  return r
}
