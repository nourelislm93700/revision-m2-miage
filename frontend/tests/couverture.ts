import { mkdirSync, writeFileSync } from 'node:fs'
import type { PyodideAPI } from 'pyodide'
import type { WebR } from 'webr'

/** `npm run couverture` mesure aussi le Python et le R, qui tournent dans WebAssembly. */
export const mesurer = !!process.env.COUVERTURE_WASM

type Lignes = Record<string, { toutes: number[]; vues: number[] }>

/** Format générique de Sonar : un fichier par langage. */
function ecrire(langage: string, fichiers: Lignes) {
  const xml = Object.entries(fichiers).map(([nom, { toutes, vues }]) => {
    const lignes = [...new Set(toutes)].sort((a, b) => a - b).map((l) => `    <lineToCover lineNumber="${l}" covered="${vues.includes(l)}"/>`)
    console.info(`${nom} : ${lignes.filter((l) => l.includes('true')).length} lignes sur ${lignes.length}`)
    return `  <file path="frontend/src/moteurs/${nom}">\n${lignes.join('\n')}\n  </file>`
  })
  mkdirSync('coverage-wasm', { recursive: true })
  writeFileSync(`coverage-wasm/${langage}.xml`, `<coverage version="1">\n${xml.join('\n')}\n</coverage>\n`)
}

/** sys.monitoring signale chaque ligne à sa première exécution. À appeler avant d'importer les modules. */
export const suivrePython = (py: PyodideAPI) => py.runPython(`
import sys, os
_vues = {}
def _ligne(code, n):
    _vues.setdefault(os.path.basename(code.co_filename), set()).add(n)
    return sys.monitoring.DISABLE
sys.monitoring.use_tool_id(1, 'couverture')
sys.monitoring.register_callback(1, sys.monitoring.events.LINE, _ligne)
sys.monitoring.set_events(1, sys.monitoring.events.LINE)
`)

export function bilanPython(py: PyodideAPI, modules: string[]) {
  py.globals.set('_modules', JSON.stringify(modules))
  ecrire('python', JSON.parse(py.runPython(`
import json
def _lignes(code):
    l = {n for _, _, n in code.co_lines() if n}
    # La ligne « def » d'une fonction est comptée dans le module, pas dans la fonction.
    l -= {code.co_firstlineno} if code.co_name != '<module>' else set()
    return l.union(*(_lignes(c) for c in code.co_consts if hasattr(c, 'co_lines')))
json.dumps({m: {'toutes': sorted(_lignes(compile(open(m).read(), m, 'exec'))), 'vues': sorted(_vues.get(m, ()))} for m in json.loads(_modules)})
`)))
}

/** R n'a pas de compteur de lignes : on en glisse un devant chaque instruction, comme le paquet covr. */
const compteurR = `
.vues <- list()
.toutes <- list()
.vu <- function(f, l) { .vues[[f]] <<- union(.vues[[f]], l); invisible() }
.compter <- function(e, f, l) { .toutes[[f]] <<- union(.toutes[[f]], l); as.call(list(as.name("{"), bquote(.vu(.(f), .(l))), e)) }
.instrumenter <- function(e, f) {
  if (!is.call(e)) return(e)
  if (identical(e[[1]], as.name("{"))) {
    refs <- attr(e, "srcref")
    if (length(e) > 1) for (i in 2:length(e)) e[[i]] <- .compter(.instrumenter(e[[i]], f), f, as.integer(refs[[i]][1]))
    return(e)
  }
  if (identical(e[[1]], as.name("function"))) { e[[3]] <- .instrumenter(e[[3]], f); return(e) }
  for (i in seq_along(e)) if (!identical(e[[i]], quote(expr = )) && is.call(e[[i]])) e[[i]] <- .instrumenter(e[[i]], f)
  e
}
.charger <- function(f, texte) {
  .vues[[f]] <<- integer(); .toutes[[f]] <<- integer()
  blocs <- parse(text = texte, keep.source = TRUE); refs <- attr(blocs, "srcref")
  for (i in seq_along(blocs)) {
    l <- as.integer(refs[[i]][1]); .toutes[[f]] <<- union(.toutes[[f]], l)
    eval(.instrumenter(blocs[[i]], f), globalenv()); .vu(f, l)
  }
}
`

export async function suivreR(r: WebR, fichiers: Record<string, string>) {
  await r.evalRVoid(compteurR)
  for (const [f, texte] of Object.entries(fichiers)) await r.evalRVoid('.charger(f, texte)', { env: { f, texte } })
}

export async function bilanR(r: WebR, fichiers: string[]) {
  const lire = async (table: string, f: string) => (await r.evalRString(`paste(${table}[[f]], collapse = ",")`, { env: { f } })).split(',').filter(Boolean).map(Number)
  const bilan: Lignes = {}
  for (const f of fichiers) bilan[f] = { toutes: await lire('.toutes', f), vues: await lire('.vues', f) }
  ecrire('r', bilan)
}
