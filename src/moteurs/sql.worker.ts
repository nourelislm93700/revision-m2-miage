import initSqlJs, { type SqlJsStatic } from 'sql.js'
import { verifierSql } from './banc-sql.ts'

let moteur: Promise<SqlJsStatic> | undefined

self.onmessage = async ({ data }) => {
  const { id, base, code, ex, jeu } = data
  try {
    moteur ??= initSqlJs({ locateFile: () => `${base}moteurs/sql/sql-wasm.wasm` })
    const SQL = await moteur
    self.postMessage({ id, pret: true })
    self.postMessage({ id, valeur: verifierSql(SQL, code, ex, jeu) })
  } catch (e) {
    moteur = undefined
    self.postMessage({ id, panne: (e as Error).message })
  }
}
