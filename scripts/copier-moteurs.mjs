// Copie les moteurs d'exécution (SQLite et Python) dans public/moteurs.
// Le site fonctionne ainsi sans dépendre d'un serveur externe.
import { copyFileSync, mkdirSync } from 'node:fs'

const copies = [
  ['sql.js/dist', 'sql', ['sql-wasm.wasm']],
  ['pyodide', 'pyodide', ['pyodide.mjs', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json']],
]

for (const [source, cible, fichiers] of copies) {
  mkdirSync(`public/moteurs/${cible}`, { recursive: true })
  for (const f of fichiers) copyFileSync(`node_modules/${source}/${f}`, `public/moteurs/${cible}/${f}`)
}
