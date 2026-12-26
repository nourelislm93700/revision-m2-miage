import { javascriptLanguage } from '@codemirror/lang-javascript'
import { Aggregator, find as chercher, updateMany as majPlusieurs, updateOne as majUn } from 'mingo'
import type { Exercice } from '../contenu/schema.ts'
import type { ErreurPython, ResultatPython } from './client.ts'
import { jeuxMongo, type Doc } from './jeux-mongo.ts'

/** Petit MongoDB en mémoire : les requêtes sont calculées par mingo, le reste imite mongosh. */
type Cles = Record<string, 1 | -1 | 'hashed'>
interface Index { name: string; key: Cles; unique?: boolean }

class ErreurMongo extends Error {
  conseil: string
  constructor(message: string, conseil: string) {
    super(message)
    this.name = 'MongoServerError'
    this.conseil = conseil
  }
}

const estObjet = (v: unknown): v is Doc => typeof v === 'object' && v !== null && !Array.isArray(v) && !(v instanceof Date) && !(v instanceof ObjectId)

class ObjectId {
  hex: string
  constructor(hex = [...crypto.getRandomValues(new Uint8Array(12))].map((o) => o.toString(16).padStart(2, '0')).join('')) {
    if (!/^[0-9a-f]{24}$/i.test(hex)) throw new ErreurMongo(`ObjectId("${hex}") : 24 caractères hexadécimaux attendus`, 'Un ObjectId se copie entier, entre guillemets.')
    this.hex = hex
  }
  toString() { return this.hex }
}

/** Ordre des codes de caractères, le même sur tous les PC. */
const parCode = (a: unknown, b: unknown) => Number(a! > b!) - Number(a! < b!)

const copier = <T>(v: T): T => {
  if (Array.isArray(v)) return v.map(copier) as T
  return estObjet(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copier(x)])) as T : v
}

/** Valeurs d'un chemin pointé, en traversant les tableaux comme MongoDB. */
function valeurs(doc: unknown, chemin: string[]): unknown[] {
  if (Array.isArray(doc)) return chemin.length ? doc.flatMap((d) => valeurs(d, chemin)) : doc
  if (!chemin.length) return [doc]
  return estObjet(doc) && chemin[0] in doc ? valeurs(doc[chemin[0]], chemin.slice(1)) : []
}

const typesBson: Record<string, (v: unknown) => boolean> = {
  string: (v) => typeof v === 'string',
  number: (v) => typeof v === 'number',
  int: (v) => Number.isInteger(v),
  long: (v) => Number.isInteger(v),
  // mongosh range 1 comme un int : « double » refuse alors un score entier.
  double: (v) => typeof v === 'number' && !Number.isInteger(v),
  bool: (v) => typeof v === 'boolean',
  date: (v) => v instanceof Date,
  array: Array.isArray,
  object: estObjet,
  objectId: (v) => v instanceof ObjectId,
  null: (v) => v === null,
}

/** Première règle non respectée, ou null. */
export function valider(regle: Doc, v: unknown, chemin = 'document'): string | null {
  const types = regle.bsonType === undefined ? [] : [regle.bsonType].flat() as string[]
  for (const t of types) if (!(t in typesBson)) throw new ErreurMongo(`Unknown type name alias: ${t}`, `Le type « ${t} » n’existe pas. Types courants : string, int, double, number, bool, date, array, object.`)
  if (types.length && !types.some((t) => typesBson[t](v))) return `${chemin} n’a pas le type ${types.join(' ou ')}`
  if (typeof v === 'number') {
    if (typeof regle.minimum === 'number' && v < regle.minimum) return `${chemin} vaut ${v}, sous le minimum ${regle.minimum}`
    if (typeof regle.maximum === 'number' && v > regle.maximum) return `${chemin} vaut ${v}, au-dessus du maximum ${regle.maximum}`
  }
  if (Array.isArray(regle.enum) && !regle.enum.includes(v)) return `${chemin} n’est pas dans la liste autorisée`
  if (Array.isArray(v) && estObjet(regle.items)) for (const [i, x] of v.entries()) { const e = valider(regle.items, x, `${chemin}[${i}]`); if (e) return e }
  if (estObjet(v)) {
    for (const c of (regle.required as string[] | undefined) ?? []) if (!(c in v)) return `le champ obligatoire ${c} manque`
    const props = (regle.properties ?? {}) as Record<string, Doc>
    for (const [c, r] of Object.entries(props)) if (c in v) { const e = valider(r, v[c], c); if (e) return e }
    if (regle.additionalProperties === false) for (const c of Object.keys(v)) if (!(c in props)) return `le champ ${c} n’est pas prévu`
  }
  return null
}

const verifierFiltre = (f: unknown, methode: string) => {
  if (!estObjet(f)) throw new ErreurMongo(`${methode} attend un objet`, `Écris le critère entre accolades : ${methode}({ champ: valeur }).`)
}

class Curseur {
  protected tri?: Record<string, 1 | -1>
  protected max = Infinity
  protected saut = 0
  protected coll: Collection
  protected filtre: Doc
  protected projection?: Doc
  constructor(coll: Collection, filtre: Doc, projection?: Doc) { this.coll = coll; this.filtre = filtre; this.projection = projection }
  sort(t: Record<string, 1 | -1>) {
    if (!estObjet(t) || Object.values(t).some((v) => v !== 1 && v !== -1)) throw new ErreurMongo('bad sort specification', 'Le tri s’écrit { champ: 1 } (croissant) ou { champ: -1 } (décroissant).')
    this.tri = t
    return this
  }
  limit(n: number) { this.max = n || Infinity; return this }
  skip(n: number) { this.saut = n; return this }
  readPref() { return this }
  pretty() { return this }
  toArray(): Doc[] {
    const c = chercher<Doc>(this.coll.docs as never, this.filtre as never, (this.projection ?? {}) as never)
    if (this.tri) c.sort(this.tri as never)
    if (this.saut) c.skip(this.saut)
    if (this.max !== Infinity) c.limit(this.max)
    return (c.all() as Doc[]).map(copier)
  }
  forEach(f: (d: Doc) => void) { this.toArray().forEach((d) => f(d)) }
  map<T>(f: (d: Doc) => T) { return this.toArray().map((d) => f(d)) }
  count() { return this.toArray().length }
  size() { return this.count() }
  explain() { return expliquer(this.coll, this.filtre, this.tri, this.toArray().length) }
}

/**
 * Plan simplifié. Un index sert si son premier champ est filtré ou trié. Les égalités d'abord,
 * puis le premier intervalle, bornent les clés lues. Le vrai MongoDB fait quelques sauts de plus.
 */
function expliquer(coll: Collection, filtre: Doc, tri: Record<string, 1 | -1> | undefined, rendus: number) {
  const plat = Object.assign({}, filtre, ...((filtre.$and as Doc[] | undefined) ?? [])) as Doc
  const egal = (c: string) => c in plat && (!estObjet(plat[c]) || Object.keys(plat[c]).every((o) => o === '$eq'))
  const filtre1 = (c: string) => c in plat && !c.startsWith('$')
  const champsTri = Object.entries(tri ?? {})
  let mieux: { nom: string; cles: number; docs: number; trie: boolean } | null = null
  for (const ix of coll.index) {
    const champs = Object.keys(ix.key)
    let n = 0
    while (n < champs.length && egal(champs[n])) n++
    const suite = champs.slice(n)
    const trie = champsTri.length > 0 && champsTri.every(([c], k) => suite[k] === c) && [1, -1].some((s) => champsTri.every(([c, v]) => ix.key[c] === v * s))
    const bornes = champs.slice(0, filtre1(suite[0]) ? n + 1 : n)
    if (!bornes.length && !trie) continue
    const passe = (d: Doc, liste: string[]) => !liste.length || chercher([d] as never, Object.fromEntries(liste.map((c) => [c, plat[c]])) as never).all().length > 0
    const cles = coll.docs.filter((d) => passe(d, bornes)).length
    const docs = coll.docs.filter((d) => passe(d, champs.filter(filtre1))).length
    if (!mieux || cles + docs + (trie ? 0 : 1) < mieux.cles + mieux.docs + (mieux.trie ? 0 : 1)) mieux = { nom: ix.name, cles, docs, trie }
  }
  const lecture: Doc = mieux ? { stage: 'FETCH', inputStage: { stage: 'IXSCAN', indexName: mieux.nom } } : { stage: 'COLLSCAN' }
  return {
    simulation: 'Plan calculé par le site. Compteurs simplifiés, pas de temps mesuré.',
    queryPlanner: { winningPlan: champsTri.length && !mieux?.trie ? { stage: 'SORT', inputStage: lecture } : lecture },
    executionStats: { nReturned: rendus, totalKeysExamined: mieux?.cles ?? 0, totalDocsExamined: mieux?.docs ?? coll.docs.length },
  }
}

class Collection {
  docs: Doc[]
  index: Index[] = [{ name: '_id_', key: { _id: 1 } }]
  regle?: Doc
  private nom: string
  private base: Base
  constructor(base: Base, nom: string, docs: Doc[] = []) { this.base = base; this.nom = nom; this.docs = docs }

  find(filtre: Doc = {}, projection?: Doc) {
    verifierFiltre(filtre, 'find')
    const modes = new Set(Object.entries(projection ?? {}).filter(([c, v]) => c !== '_id' && (v === 0 || v === 1)).map(([, v]) => v))
    if (modes.size > 1) throw new ErreurMongo('Cannot do exclusion on field in inclusion projection', 'Choisis : ou les champs à garder (1), ou les champs à enlever (0). Seul _id: 0 se mélange avec des 1.')
    return new Curseur(this, filtre, projection)
  }
  findOne(filtre: Doc = {}, projection?: Doc) { return this.find(filtre, projection).limit(1).toArray()[0] ?? null }
  countDocuments(filtre: Doc = {}) { return this.find(filtre).count() }
  estimatedDocumentCount() { return this.docs.length }
  distinct(champ: string, filtre: Doc = {}) {
    if (typeof champ !== 'string') throw new ErreurMongo('distinct attend un nom de champ', 'Écris distinct("champ").')
    return [...new Set(this.find(filtre).toArray().flatMap((d) => valeurs(d, champ.split('.'))))].sort(parCode)
  }
  aggregate(pipeline: Doc[], ...reste: Doc[]) {
    const etapes = Array.isArray(pipeline) ? pipeline : [pipeline, ...reste]
    etapes.forEach((e, i) => {
      if (!estObjet(e) || Object.keys(e).length !== 1) throw new ErreurMongo('A pipeline stage specification object must contain exactly one field.', `Étape ${i + 1} : une étape = une paire d’accolades avec un seul opérateur, comme { $match: { … } }.`)
      const nom = Object.keys(e)[0]
      if (!nom.startsWith('$')) throw new ErreurMongo(`Unrecognized pipeline stage name: '${nom}'`, `Étape ${i + 1} : ajoute le dollar, $${nom}.`)
      const g = e.$group
      if (estObjet(g)) {
        if (!('_id' in g)) throw new ErreurMongo('a group specification must include an _id', 'Dans $group, la clé de regroupement s’appelle toujours _id.')
        for (const [c, v] of Object.entries(g)) if (c !== '_id' && !estObjet(v)) throw new ErreurMongo(`The field '${c}' must be an accumulator object`, `Donne à ${c} un accumulateur, par exemple { $sum: 1 } ou { $avg: "$champ" }.`)
      }
    })
    const calcul = () => (new Aggregator(etapes as never, { collectionResolver: (n: string) => this.base.coll(n).docs } as never).run(this.docs.map(copier) as never) as Doc[]).map(copier)
    return { toArray: calcul, forEach: (f: (d: Doc) => void) => calcul().forEach((d) => f(d)), map: <T>(f: (d: Doc) => T) => calcul().map((d) => f(d)), next: () => calcul()[0] ?? null, hasNext: () => calcul().length > 0, estCurseur: true }
  }

  private controler(d: Doc) {
    const e = this.regle && valider(this.regle, d)
    if (e) throw new ErreurMongo('Document failed validation', `Refusé par la validation : ${e}.`)
  }
  insertOne(d: Doc) {
    verifierFiltre(d, 'insertOne')
    const doc = { _id: new ObjectId() as unknown, ...copier(d) }
    this.controler(doc)
    if (this.docs.some((x) => String(x._id) === String(doc._id))) throw new ErreurMongo(`E11000 duplicate key error collection: ${this.nom} index: _id_`, '_id est unique : un document avec cet _id existe déjà.')
    this.docs.push(doc)
    this.base.enregistrer(this.nom, this)
    return { acknowledged: true, insertedId: doc._id }
  }
  insertMany(ds: Doc[]) {
    if (!Array.isArray(ds)) throw new ErreurMongo('insertMany attend un tableau', 'Mets les documents entre crochets : insertMany([{ … }, { … }]).')
    return { acknowledged: true, insertedIds: ds.map((d) => this.insertOne(d).insertedId) }
  }
  private modifier(maj: typeof majUn | typeof majPlusieurs, filtre: Doc, m: Doc) {
    verifierFiltre(filtre, 'update')
    if (!estObjet(m) || !Object.keys(m).length || Object.keys(m).some((k) => !k.startsWith('$'))) throw new ErreurMongo('Update document requires atomic operators', 'Le deuxième argument commence par un opérateur : { $set: { champ: valeur } }.')
    const copie = this.docs.map(copier)
    const r = maj(copie as never, filtre as never, m as never) as { matchedCount: number; modifiedCount: number }
    for (const d of copie) this.controler(d)
    this.docs = copie
    return { acknowledged: true, matchedCount: r.matchedCount, modifiedCount: r.modifiedCount }
  }
  updateOne(f: Doc, m: Doc) { return this.modifier(majUn, f, m) }
  updateMany(f: Doc, m: Doc) { return this.modifier(majPlusieurs, f, m) }
  deleteMany(f: Doc) {
    verifierFiltre(f, 'deleteMany')
    const ids = new Set(this.find(f).toArray().map((d) => String(d._id)))
    this.docs = this.docs.filter((d) => !ids.has(String(d._id)))
    return { acknowledged: true, deletedCount: ids.size }
  }
  deleteOne(f: Doc) {
    const d = this.findOne(f)
    return d ? this.deleteMany({ _id: d._id }) : { acknowledged: true, deletedCount: 0 }
  }
  createIndex(cles: Cles, options: { name?: string; unique?: boolean } = {}) {
    if (!estObjet(cles) || !Object.keys(cles).length || Object.values(cles).some((v) => ![1, -1, 'hashed'].includes(v as never))) throw new ErreurMongo('Values in the index key pattern must be 1, -1 or "hashed"', 'Un index s’écrit { champ: 1 } ou { champ1: 1, champ2: -1 }.')
    const name = options.name ?? Object.entries(cles).map(([c, v]) => `${c}_${v}`).join('_')
    if (!this.index.some((i) => i.name === name)) this.index.push({ name, key: cles, ...(options.unique && { unique: true }) })
    this.base.enregistrer(this.nom, this)
    return name
  }
  getIndexes() { return this.index.map((i) => ({ v: 2, ...i })) }
  dropIndex(n: string) { this.index = this.index.filter((i) => i.name === '_id_' || i.name !== n); return { ok: 1 } }
  drop() { this.docs = []; return this.base.oublier(this.nom) }
}

const reserves = ['constructor', 'toString', 'then', 'toJSON', 'inspect']

class Base {
  private collections = new Map<string, Collection>()
  constructor(jeu: string) {
    const j = jeuxMongo[jeu]
    if (!j) throw new Error(`Jeu de données inconnu : ${jeu}`)
    for (const [n, docs] of Object.entries(j())) this.collections.set(n, new Collection(this, n, docs))
  }
  /** Collections nommées mais encore vides : elles n'existent pas pour « show collections ». */
  private attente = new Map<string, Collection>()
  coll(n: string) {
    const c = this.collections.get(n) ?? this.attente.get(n) ?? new Collection(this, n)
    if (!this.collections.has(n)) this.attente.set(n, c)
    return c
  }
  enregistrer(n: string, c: Collection) { this.collections.set(n, c) }
  oublier(n: string) { return this.collections.delete(n) }
  noms() { return [...this.collections.keys()].sort(parCode) }
  creer(n: string, o: { validator?: { $jsonSchema?: Doc } } = {}) {
    if (this.collections.has(n)) throw new ErreurMongo(`Collection ${n} already exists.`, `La collection existe déjà. Supprime-la avec db.${n}.drop(), ou change sa règle avec collMod.`)
    const c = new Collection(this, n)
    c.regle = this.lireRegle(o)
    this.enregistrer(n, c)
    return { ok: 1 }
  }
  private lireRegle(o: Doc) {
    if (!('validator' in o)) {
      if ('$jsonSchema' in o) throw new ErreurMongo("BSON field '$jsonSchema' is an unknown field", '$jsonSchema se place dans validator : { validator: { $jsonSchema: { … } } }.')
      return undefined
    }
    const r = (o.validator as Doc)?.$jsonSchema
    if (!estObjet(r)) throw new ErreurMongo('validator sans $jsonSchema', 'La règle s’écrit { validator: { $jsonSchema: { bsonType: "object", … } } }.')
    return r
  }
  commande(c: Doc) {
    if (!('collMod' in c)) throw new ErreurMongo('commande non reproduite ici', 'Le site reproduit seulement collMod. Lance les autres commandes dans mongosh.')
    const nom = c.collMod as string
    if (!this.collections.has(nom)) throw new ErreurMongo('ns does not exist', `La collection ${nom} n’existe pas encore : crée-la d’abord.`)
    this.coll(nom).regle = this.lireRegle(c)
    return { ok: 1 }
  }
}

function exposer(base: Base): Doc {
  const db: Doc = new Proxy({} as Doc, {
    get(_, n) {
      if (typeof n !== 'string' || reserves.includes(n)) return undefined
      if (n === 'createCollection') return (nom: string, o?: Doc) => base.creer(nom, o)
      if (n === 'runCommand') return (c: Doc) => base.commande(c)
      if (n === 'getCollection') return (nom: string) => base.coll(nom)
      if (n === 'getCollectionNames') return () => base.noms()
      if (n === 'getSiblingDB') return () => db
      return base.coll(n)
    },
  })
  return db
}

/** Affichage proche de mongosh. */
export function afficher(v: unknown, retrait = ''): string {
  if (v instanceof Date) return `ISODate("${v.toISOString()}")`
  if (v instanceof ObjectId) return `ObjectId("${v.hex}")`
  if (typeof v === 'string') return JSON.stringify(v)
  if (typeof v === 'function') return '[Function]'
  if (Array.isArray(v)) {
    const plat = `[${v.map((x) => afficher(x)).join(', ')}]`
    return plat.length < 90 && !plat.includes('\n') ? plat : `[\n${v.map((x) => `${retrait}  ${afficher(x, `${retrait}  `)}`).join(',\n')}\n${retrait}]`
  }
  if (estObjet(v)) {
    const paires = Object.entries(v).map(([k, x]) => [/^[\w$]+$/.test(k) ? k : JSON.stringify(k), x] as const)
    const plat = `{ ${paires.map(([k, x]) => `${k}: ${afficher(x)}`).join(', ')} }`
    return plat.length < 90 && !plat.includes('\n') ? plat : `{\n${paires.map(([k, x]) => `${retrait}  ${k}: ${afficher(x, `${retrait}  `)}`).join(',\n')}\n${retrait}}`
  }
  return String(v)
}

/** Un curseur devient un tableau, comme quand mongosh l'affiche. */
const resoudre = (v: unknown): unknown => (v instanceof Curseur || (estObjet(v) && 'estCurseur' in v) ? (v as { toArray: () => Doc[] }).toArray() : v)

/** « use base » et « show collections » ne sont pas du JavaScript. */
const nettoyer = (code: string) => code.split('\n').map((l) => {
  const c = l.replace(';', '').trim()
  return /^use\s+\w+$/.test(c) ? '' : c === 'show collections' ? 'db.getCollectionNames()' : l
}).join('\n')

function executer(jeu: string, code: string, appel?: string, sortie: string[] = []) {
  const db = exposer(new Base(jeu))
  const ecrire = (...v: unknown[]) => void sortie.push(v.map((x) => (typeof x === 'string' ? x : afficher(resoudre(x)))).join(' '))
  const env = {
    db, print: ecrire, printjson: ecrire, console: { log: ecrire }, use: () => 'ok',
    // Avec ou sans « new », comme dans mongosh.
    ObjectId: function (h?: string) { return new ObjectId(h) },
    ISODate: (t?: string) => (t ? new Date(t) : new Date()),
    NumberInt: Math.trunc, NumberLong: Number, Int32: Math.trunc, Long: Number, Double: Number, NumberDecimal: Number,
  }
  // Point chaud Sonar (eval / new Function) assumé et sûr dans ce contexte : on exécute le code
  // que l'étudiant écrit LUI-MÊME, dans SON navigateur, dans un worker isolé coupé après 10 secondes.
  // Aucune donnée tierce ni entrée réseau n'est évaluée. C'est le même rôle que pyodide (Python) ou
  // sql.js (SQL), que Sonar ne signale pas seulement parce qu'ils sont précompilés en WebAssembly.
  // eval rend la dernière expression, comme mongosh. À revoir en « Safe » dans SonarCloud.
  const lancer = new Function('_env', '_code', 'with (_env) { return eval(_code) }') as (e: object, c: string) => unknown
  return resoudre(lancer(env, `${nettoyer(code)}\n;${appel && appel !== '_' ? `(${appel})` : ''}`))
}

/** Première ligne que JavaScript ne sait pas lire. */
export function ligneFautive(code: string): number | null {
  let pos: number | null = null
  javascriptLanguage.parser.parse(nettoyer(code)).iterate({ enter: (n) => { if (n.type.isError && pos === null) pos = n.from } })
  return pos === null ? null : code.slice(0, pos).trimEnd().split('\n').length
}

function expliquerErreur(e: Error & { conseil?: string }, code: string): ErreurPython {
  const m = e.message
  const cas: [RegExp, string][] = [
    [/unknown \w* ?operator|unregistered/i, 'Cet opérateur n’existe pas ici. Vérifie son orthographe.'],
    [/(\w+) is not defined/, 'Ce nom n’est pas connu. Un texte s’écrit entre guillemets ; une collection s’écrit db.nom.'],
    [/is not a function/, 'Cette méthode n’existe pas. Vérifie son nom et les majuscules : findOne, insertOne, createIndex.'],
    [/is not iterable|expects? (an )?array|must be an array/i, 'Un tableau est attendu ici : mets des crochets.'],
  ]
  let conseil = e.conseil ?? cas.find(([r]) => r.test(m))?.[1] ?? ''
  let ligne: number | null = null
  if (e instanceof SyntaxError) {
    ligne = ligneFautive(code)
    conseil = /\b[a-z]\w*\.\w+:/i.test(code.replace(/"[^"\n]*"|'[^'\n]*'/g, '').replaceAll(' ', ''))
      ? 'Un chemin avec un point s’écrit entre guillemets : "imdb.rating".'
      : 'Vérifie la ligne indiquée et la fin de la précédente : une accolade, un crochet, une parenthèse ou une virgule manque.'
  }
  return { type: e.name === 'Error' ? 'MongoServerError' : e.name, message: m, ligne, conseil }
}

const forme = (v: unknown): string => {
  if (Array.isArray(v)) return `[${v.map(forme).join()}]`
  if (estObjet(v)) return `{${Object.keys(v).sort(parCode).map((k) => `${k}:${forme(v[k])}`).join()}}`
  if (typeof v === 'number') return String(Number(v.toPrecision(9)))
  return afficher(v)
}

/** Explique le premier écart. `ordre` : l'ordre des documents compte. */
export function comparer(obtenu: unknown, attendu: unknown, ordre: boolean): string | null {
  if (forme(obtenu) === forme(attendu)) return null
  if (obtenu === undefined) return 'Rien n’est renvoyé. Termine par la requête elle-même, sans la mettre dans une variable.'
  if (!Array.isArray(attendu) || !attendu.some(estObjet)) return ''
  if (!Array.isArray(obtenu)) return 'Une liste de documents est attendue.'
  const [a, b] = [obtenu, attendu].map((l) => l.map(forme))
  if ([...a].sort(parCode).join('\n') === [...b].sort(parCode).join('\n')) return ordre ? 'Les bons documents, mais pas dans le bon ordre. Vérifie le tri.' : null
  const champs = (l: unknown[]) => [...new Set(l.flatMap((d) => (estObjet(d) ? Object.keys(d) : [])))]
  const [ca, cb] = [champs(obtenu), champs(attendu)]
  const [trop, manque] = [ca.filter((c) => !cb.includes(c)), cb.filter((c) => !ca.includes(c))]
  if (obtenu.length !== attendu.length) return `${obtenu.length} document${obtenu.length > 1 ? 's' : ''} au lieu de ${attendu.length}. ${obtenu.length > attendu.length ? 'Une condition manque ou est trop large.' : 'Une condition est trop stricte, ou un nom de champ est faux.'}`
  if (manque.length) return `Champ manquant : ${manque.join(', ')}.`
  if (trop.length) return trop.includes('_id') ? '_id est toujours renvoyé, sauf si tu écris _id: 0.' : `Champ en trop : ${trop.join(', ')}.`
  const faux = cb.find((c) => (obtenu as Doc[]).map((d) => forme(d[c])).sort(parCode).join() !== (attendu as Doc[]).map((d) => forme(d[c])).sort(parCode).join())
  if (faux && (obtenu as Doc[]).every((d) => d[faux] === null || d[faux] === 0)) return `${faux} est vide partout. Pour lire un champ, il faut un dollar : "$champ".`
  return faux ? `Les valeurs de ${faux} sont différentes.` : 'Les valeurs ne sont pas associées aux bons documents.'
}

export function verifierMongo(code: string, ex: Pick<Exercice, 'jeu' | 'solution' | 'verif'>): ResultatPython {
  const vide = { tests: [], sortie: '', jobs: [], paires: 0 }
  const sortie: string[] = []
  try {
    const v = executer(ex.jeu, code, undefined, sortie)
    if (v !== undefined) {
      const l = Array.isArray(v) && v.length > 5 ? v.slice(0, 5) : v
      sortie.push(typeof l === 'string' ? l : afficher(l) + (l !== v ? `\n… ${(v as unknown[]).length} résultats, les 5 premiers sont affichés` : ''))
    }
  } catch (e) {
    return { ...vide, sortie: sortie.join('\n'), erreur: expliquerErreur(e as Error, code) }
  }
  const ordre = /\.sort\(|\$sort\b/.test(ex.solution)
  const tests = (ex.verif.tests ?? []).map((t) => {
    // « = » : le résultat attendu est celui de la solution.
    const attendu = t.attendu === '=' ? executer(ex.jeu, ex.solution, t.appel) : executer(ex.jeu, '', t.attendu)
    const court = (v: unknown) => { const s = afficher(v); return s.length > 400 ? `${s.slice(0, 400)}…` : s }
    try {
      const obtenu = executer(ex.jeu, code, t.appel)
      const indice = comparer(obtenu, attendu, ordre)
      return { nom: t.nom, attendu: court(attendu), obtenu: court(obtenu), juste: indice === null, erreur: null, indice: indice || undefined }
    } catch (e) {
      return { nom: t.nom, attendu: court(attendu), obtenu: null, juste: false, erreur: expliquerErreur(e as Error, code) }
    }
  })
  return { ...vide, tests, erreur: null, sortie: sortie.join('\n').slice(0, 6000) }
}
