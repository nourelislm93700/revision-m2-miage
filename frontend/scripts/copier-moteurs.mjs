// Copie les moteurs d'exécution (SQLite, Python et R) dans public/moteurs.
// Le site fonctionne ainsi sans dépendre d'un serveur externe.
import { copyFileSync, cpSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { preparerPaquets } from './paquets-python.mjs'

const { resolve } = createRequire(import.meta.url)

const copies = [
  [dirname(resolve('sql.js')), 'sql', ['sql-wasm.wasm']],
  [dirname(resolve('pyodide')), 'pyodide', ['pyodide.mjs', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json']],
]

const webr = dirname(resolve('webr'))
for (const f of ['R.js', 'R.wasm', 'libRblas.so', 'libRlapack.so', 'webr-worker.js', 'vfs']) cpSync(join(webr, f), `public/moteurs/webr/${f}`, { recursive: true })

for (const [source, cible, fichiers] of copies) {
  mkdirSync(`public/moteurs/${cible}`, { recursive: true })
  for (const f of fichiers) copyFileSync(join(source, f), `public/moteurs/${cible}/${f}`)
}

await preparerPaquets('public/moteurs/pyodide')
