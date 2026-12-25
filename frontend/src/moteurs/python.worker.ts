import banc from './banc.py?raw'
import donnees from './donnees.py?raw'
import minispark from './minispark.py?raw'

interface Py {
  FS: { writeFile: (chemin: string, texte: string) => void }
  runPython: (code: string) => unknown
  globals: { set: (nom: string, valeur: unknown) => void }
}

let moteur: Promise<Py> | undefined

async function charger(base: string): Promise<Py> {
  const url = `${base}moteurs/pyodide/`
  const { loadPyodide } = await import(/* @vite-ignore */ `${url}pyodide.mjs`)
  const py: Py = await loadPyodide({ indexURL: url })
  for (const [nom, texte] of Object.entries({ minispark, donnees, banc })) py.FS.writeFile(`${nom}.py`, texte)
  py.runPython('import sys; sys.path.insert(0, "."); import donnees, banc, json')
  return py
}

self.onmessage = async ({ data }) => {
  const { id, base, action, code, solution, tests } = data
  try {
    moteur ??= charger(base)
    const py = await moteur
    self.postMessage({ id, pret: true })
    if (action === 'prechauffer') return self.postMessage({ id, valeur: null })
    if (action === 'reinitialiser') {
      py.runPython('banc.carnet_reinitialiser()')
      return self.postMessage({ id, valeur: null })
    }
    py.globals.set('_demande', JSON.stringify({ code, solution, tests }))
    const appel = action === 'cellule' ? 'banc.carnet_executer(_d["code"])' : 'banc.verifier(_d["code"], _d["solution"], _d["tests"])'
    self.postMessage({ id, valeur: JSON.parse(py.runPython(`_d = json.loads(_demande); ${appel}`) as string) })
  } catch (e) {
    self.postMessage({ id, panne: (e as Error).message })
  }
}
