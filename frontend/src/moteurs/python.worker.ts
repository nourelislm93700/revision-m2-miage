import banc from './banc.py?raw'
import donneesMl from './donnees_ml.py?raw'
import donnees from './donnees.py?raw'
import donneesGraphe from './donnees_graphe.py?raw'
import outils from './outils_simules.py?raw'
import dataframe from './mini_dataframe.py?raw'
import flink from './mini_flink.py?raw'
import miniKeras from './mini_keras.py?raw'
import kafka from './mini_kafka.py?raw'
import mapreduce from './mini_mapreduce.py?raw'
import minispark from './minispark.py?raw'

interface Py {
  FS: { writeFile: (chemin: string, texte: string) => void }
  runPython: (code: string) => unknown
  loadPackage: (urls: string[]) => Promise<unknown>
  unpackArchive: (octets: ArrayBuffer, format: string) => void
  globals: { set: (nom: string, valeur: unknown) => void }
}

let moteur: Promise<Py> | undefined
let bibliotheques: Promise<void> | undefined
let rdf: Promise<void> | undefined

async function charger(base: string): Promise<Py> {
  const url = `${base}moteurs/pyodide/`
  const { loadPyodide } = await import(/* @vite-ignore */ `${url}pyodide.mjs`)
  const py: Py = await loadPyodide({ indexURL: url })
  for (const [nom, texte] of Object.entries({ minispark, mini_mapreduce: mapreduce, mini_kafka: kafka, mini_keras: miniKeras, mini_flink: flink, mini_dataframe: dataframe, donnees, banc })) py.FS.writeFile(`${nom}.py`, texte)
  py.runPython('import sys; sys.path.insert(0, "."); import donnees, banc, json')
  return py
}

/** Charge un groupe de bibliothèques, seulement pour les TD qui en ont besoin. */
async function installer(py: Py, base: string, groupe: 'ml' | 'graphe') {
  const url = `${base}moteurs/pyodide/`
  const lire = async (adresse: string) => {
    const r = await fetch(adresse)
    if (!r.ok) throw new Error('Les bibliothèques Python sont introuvables. Vérifie ta connexion, puis relance « docker compose up --build ».')
    return r
  }
  const tous: { url: string; pur: boolean; groupe: string }[] = await (await lire(`${url}paquets.json`)).json()
  const liste = tous.filter((p) => p.groupe === groupe)
  await py.loadPackage(liste.filter((p) => !p.pur).map((p) => new URL(p.url, url).href))
  for (const p of liste.filter((x) => x.pur)) py.unpackArchive(await (await lire(new URL(p.url, url).href)).arrayBuffer(), 'wheel')
}

/** numpy, pandas et scikit-learn : 26 Mo. */
async function chargerMl(py: Py, base: string) {
  await installer(py, base, 'ml')
  py.FS.writeFile('donnees_ml.py', donneesMl)
  py.FS.writeFile('outils_simules.py', outils)
  // Importé ici, avant le signal « prêt » : sinon un PC lent dépasse le délai d'exécution de l'exercice.
  py.runPython('import donnees_ml, sklearn.linear_model, sklearn.ensemble, sklearn.cluster, sklearn.model_selection, sklearn.pipeline, sklearn.metrics')
}

/** rdflib : moins de 1 Mo. */
async function chargerRdf(py: Py, base: string) {
  await installer(py, base, 'graphe')
  py.FS.writeFile('donnees_graphe.py', donneesGraphe)
  // La première requête charge la grammaire de SPARQL : on le fait ici, avant le signal « prêt ».
  py.runPython('import donnees_graphe; list(donnees_graphe.vide().query("SELECT ?s WHERE { ?s ?p ?o }"))')
}

self.onmessage = async ({ data }) => {
  const { id, base, action, code, solution, tests, jeu = 'spark' } = data
  try {
    moteur ??= charger(base)
    const py = await moteur
    if (['ml', 'outils', 'keras'].includes(jeu)) await (bibliotheques ??= chargerMl(py, base))
    if (jeu === 'graphe') await (rdf ??= chargerRdf(py, base))
    self.postMessage({ id, pret: true })
    if (action === 'prechauffer') return self.postMessage({ id, valeur: null })
    if (action === 'reinitialiser') {
      py.runPython('banc.carnet_reinitialiser()')
      return self.postMessage({ id, valeur: null })
    }
    py.globals.set('_demande', JSON.stringify({ code, solution, tests, jeu }))
    const appel = action === 'cellule' ? 'banc.carnet_executer(_d["code"])' : 'banc.verifier(_d["code"], _d["solution"], _d["tests"], _d["jeu"])'
    self.postMessage({ id, valeur: JSON.parse(py.runPython(`_d = json.loads(_demande); ${appel}`) as string) })
  } catch (e) {
    bibliotheques = undefined
    self.postMessage({ id, panne: (e as Error).message })
  }
}
