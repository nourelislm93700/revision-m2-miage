// Télécharge numpy, pandas, scikit-learn, imbalanced-learn et rdflib une seule fois, puis les sert avec le site.
// Sans connexion, la construction continue : le navigateur ira les chercher en ligne à la première utilisation.
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const { resolve } = createRequire(import.meta.url)
const pyodide = dirname(resolve('pyodide'))
const { packages } = JSON.parse(readFileSync(join(pyodide, 'pyodide-lock.json'), 'utf8'))
const { version } = JSON.parse(readFileSync(join(pyodide, 'package.json'), 'utf8'))
export const cache = fileURLToPath(new URL('../../node_modules/.cache/paquets-python/', import.meta.url))

function dependances(noms, vus = new Set()) {
  for (const n of noms.map((x) => x.toLowerCase())) {
    if (vus.has(n)) continue
    vus.add(n)
    dependances(packages[n].depends, vus)
  }
  return vus
}

const officiels = [...dependances(['scikit-learn', 'pandas'])].map((n) => ({
  fichier: packages[n].file_name,
  sha256: packages[n].sha256,
  url: `https://cdn.jsdelivr.net/pyodide/v${version}/full/${packages[n].file_name}`,
}))
// Écrits en Python pur, absents de Pyodide : ils viennent de PyPI.
const purs = [
  { projet: 'imbalanced-learn/0.14.2', fichier: 'imbalanced_learn-0.14.2-py3-none-any.whl', sha256: 'f9b81c47231aa1e3a71a1e4b3cc85b42e3b14f85e3a36922f3323c4da23605ef' },
  { projet: 'sklearn-compat/0.1.7', fichier: 'sklearn_compat-0.1.7-py3-none-any.whl', sha256: 'b469e0d83bbf6717be3bfd9b46f1a7c219bf98f3c7be5535e302c6a578fa94c4' },
  { projet: 'rdflib/7.6.0', fichier: 'rdflib-7.6.0-py3-none-any.whl', sha256: '30c0a3ebf4c0e09215f066be7246794b6492e054e782d7ac2a34c9f70a15e0dd', groupe: 'graphe' },
  { projet: 'pyparsing/3.3.4', fichier: 'pyparsing-3.3.4-py3-none-any.whl', sha256: '908d480b884e4c8418067f47abf4c4a90ac920b2b4e9436d6ca18080337b2dac', groupe: 'graphe' },
]

const conforme = (chemin, sha256) => existsSync(chemin) && createHash('sha256').update(readFileSync(chemin)).digest('hex') === sha256

export async function preparerPaquets(cible) {
  mkdirSync(cache, { recursive: true })
  const liste = []
  for (const p of [...officiels, ...purs]) {
    const local = join(cache, p.fichier)
    let url = p.url
    try {
      if (!conforme(local, p.sha256)) {
        if (!url) url = (await (await fetch(`https://pypi.org/pypi/${p.projet}/json`)).json()).urls.find((u) => u.filename === p.fichier).url
        const r = await fetch(url)
        if (!r.ok) throw new Error(`${r.status}`)
        writeFileSync(local, Buffer.from(await r.arrayBuffer()))
        if (!conforme(local, p.sha256)) throw new Error('empreinte incorrecte')
      }
      copyFileSync(local, join(cible, p.fichier))
      liste.push({ fichier: p.fichier, url: p.fichier, pur: !p.url, groupe: p.groupe ?? 'ml' })
    } catch (e) {
      console.warn(`Paquet Python non téléchargé : ${p.fichier} (${e.cause?.code ?? e.message}).`)
      if (url) liste.push({ fichier: p.fichier, url, pur: !p.url, groupe: p.groupe ?? 'ml' })
    }
  }
  writeFileSync(join(cible, 'paquets.json'), JSON.stringify(liste))
}
