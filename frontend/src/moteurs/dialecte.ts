/**
 * Simulation de Snowflake et de Databricks au-dessus de SQLite.
 * Les commandes absentes de SQLite (MERGE, STREAM, TASK, COPY INTO, TRY_CAST…) sont traduites.
 * Rien ne s'exécute dans un vrai compte : l'état du compte tient dans des tables dont le nom commence par « _ ».
 */
import type { Database } from 'sql.js'

export type Dialecte = 'snowflake' | 'databricks'
type Cellule = string | number | null
export interface Resultat { colonnes: string[]; lignes: Cellule[][] }

interface Jeton { t: 'mot' | 'nombre' | 'chaine' | 'cite' | 'vide' | 'signe'; v: string }

const motif = /(--[^\n]*|\/\*[\s\S]*?\*\/|\s+)|('(?:[^']|'')*')|("(?:[^"]|"")*"|`[^`]*`)|(\d+(?:\.\d+)?)|([A-Za-zÀ-ÿ_][\wÀ-ÿ$]*)|(::|<>|!=|<=|>=|\|\||[\s\S])/g

function lire(code: string): Jeton[] {
  const r: Jeton[] = []
  for (const m of code.matchAll(motif)) {
    if (m[1] !== undefined) r.push({ t: 'vide', v: ' ' })
    else if (m[2] !== undefined) r.push({ t: 'chaine', v: m[2] })
    else if (m[3] !== undefined) r.push({ t: 'cite', v: m[3][0] === '`' ? `"${m[3].slice(1, -1)}"` : m[3] })
    else if (m[4] !== undefined) r.push({ t: 'nombre', v: m[4] })
    else if (m[5] !== undefined) r.push({ t: 'mot', v: m[5] })
    else {
      if (m[6] === "'") throw new Error('Un texte n’est pas terminé : il manque une apostrophe.')
      r.push({ t: 'signe', v: m[6] })
    }
  }
  return r
}

const ecrire = (j: Jeton[]) => j.map((x) => x.v).join('').trim()
const est = (j: Jeton | undefined, mot: string) => j?.t === 'mot' && j.v.toUpperCase() === mot
const signe = (j: Jeton | undefined, s: string) => j?.t === 'signe' && j.v === s

/** Sépare les instructions, sans se laisser tromper par un point-virgule dans un texte ou un commentaire. */
export function decouper(code: string): Jeton[][] {
  const r: Jeton[][] = [[]]
  for (const j of lire(code)) {
    if (signe(j, ';')) r.push([])
    else r[r.length - 1].push(j)
  }
  return r.map((x) => x.filter((j, i) => j.t !== 'vide' || (i > 0 && x[i - 1].t !== 'vide'))).filter((x) => x.some((j) => j.t !== 'vide'))
}

function fermante(j: Jeton[], ouverte: number): number {
  let p = 0
  for (let i = ouverte; i < j.length; i++) {
    if (signe(j[i], '(')) p++
    else if (signe(j[i], ')') && --p === 0) return i
  }
  throw new Error('Une parenthèse ouverte n’est jamais fermée.')
}

/** Position d'un mot-clé hors de toute parenthèse, à partir de `debut`. */
function trouver(j: Jeton[], mots: string[], debut = 0): number {
  let p = 0
  for (let i = debut; i < j.length; i++) {
    if (signe(j[i], '(')) p++
    else if (signe(j[i], ')')) p--
    else if (p === 0 && est(j[i], mots[0])) {
      let k = i
      if (mots.slice(1).every((m) => { do k++; while (j[k]?.t === 'vide'); return est(j[k], m) })) return i
    }
  }
  return -1
}

const mot = (v: string): Jeton => ({ t: 'mot', v })
const s = (v: string): Jeton => ({ t: 'signe', v })
const plein = (j: Jeton[], i: number, pas: 1 | -1) => { do i += pas; while (j[i]?.t === 'vide'); return i }

/** Réécrit les expressions propres aux deux plateformes. */
function traduire(entree: Jeton[]): Jeton[] {
  let j = [...entree]
  // base.schema.table et RAW.table : la simulation n'a qu'un seul espace de noms.
  for (let i = 0; i < j.length; i++) {
    if (j[i].t !== 'mot' || !signe(j[i + 1], '.')) continue
    const trois = j[i + 2]?.t === 'mot' && signe(j[i + 3], '.') && j[i + 4]?.t === 'mot'
    if (trois) j.splice(i, 4)
    else if (/^(RAW|CURATED|DEFAULT|BRONZE|SILVER|GOLD)$/i.test(j[i].v)) j.splice(i, 2)
  }
  // expression::TYPE devient CAST(expression AS TYPE)
  for (let i = j.length - 1; i >= 0; i--) {
    if (!signe(j[i], '::')) continue
    let d = plein(j, i, -1)
    if (signe(j[d], ')')) {
      let p = 0
      for (; d >= 0; d--) {
        if (signe(j[d], ')')) p++
        else if (signe(j[d], '(') && --p === 0) break
      }
      if (j[d - 1]?.t === 'mot') d--
    }
    while (signe(j[d - 1], '.') && d > 1) d -= 2
    let f = plein(j, i, 1)
    if (signe(j[f + 1], '(')) f = fermante(j, f + 1)
    j = [...j.slice(0, d), mot('CAST'), s('('), ...j.slice(d, i), s(' '), mot('AS'), s(' '), ...j.slice(i + 1, f + 1), s(')'), ...j.slice(f + 1)]
    i = j.length
  }
  // CAST et TRY_CAST stricts : SQLite convertirait « date_invalide » en 0 sans rien dire.
  for (let i = j.length - 1; i >= 0; i--) {
    if (!est(j[i], 'CAST') && !est(j[i], 'TRY_CAST')) continue
    const o = plein(j, i, 1)
    if (!signe(j[o], '(')) continue
    const f = fermante(j, o)
    const dedans = j.slice(o + 1, f)
    let as = -1
    for (let k = trouver(dedans, ['AS']); k >= 0; k = trouver(dedans, ['AS'], k + 1)) as = k
    if (as < 0) throw new Error(`${j[i].v.toUpperCase()} s’écrit ${j[i].v.toUpperCase()}(valeur AS TYPE).`)
    const type = ecrire(dedans.slice(as + 1)).toUpperCase().replace(/\s+/g, '')
    j.splice(i, f - i + 1, mot(est(j[i], 'CAST') ? '_cast' : '_try_cast'), s('('), ...dedans.slice(0, as), s(','), { t: 'chaine', v: `'${type}'` }, s(')'))
  }
  return j.flatMap((x, i): Jeton[] => {
    // Snowflake et Databricks gardent les décimales d'une division d'entiers, pas SQLite.
    if (signe(x, '/')) return [s('*'), { t: 'nombre', v: '1.0' }, s('/')]
    if (est(x, 'ILIKE')) return [mot('LIKE')]
    if (est(x, 'DATE') && j[plein(j, i, 1)]?.t === 'chaine') return []
    if ((est(x, 'IFF') || est(x, 'IF')) && signe(j[i + 1], '(')) return [mot('iif')]
    if (est(x, 'QUALIFY')) throw new Error('QUALIFY existe dans Snowflake et Databricks, mais pas dans cette simulation. Calcule ROW_NUMBER dans une sous-requête, puis filtre avec WHERE rn = 1.')
    return [x]
  })
}

export function convertir(v: Cellule, type: string): Cellule {
  if (v === null) return null
  const m = type.match(/^(\w+)(?:\((\d+)(?:,(\d+))?\))?$/)
  const nom = m?.[1] ?? type
  const refus = () => new Error(`Conversion impossible : « ${v} » n’est pas de type ${type}. CAST arrête la requête, TRY_CAST renverrait NULL.`)
  if (/^(STRING|VARCHAR|TEXT|CHAR)$/.test(nom)) return String(v)
  if (/^(DATE|TIMESTAMP|TIMESTAMP_NTZ|DATETIME)$/.test(nom)) {
    const d = String(v).trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})(.*)$/)
    const iso = d && `${d[1]}-${d[2].padStart(2, '0')}-${d[3].padStart(2, '0')}`
    if (!d || !iso || valide(iso).toISOString().slice(0, 10) !== iso) throw refus()
    return nom === 'DATE' ? iso : iso + (d[4] || ' 00:00:00')
  }
  if (nom === 'BOOLEAN') {
    if (/^(true|1|t|yes)$/i.test(String(v))) return 1
    if (/^(false|0|f|no)$/i.test(String(v))) return 0
    throw refus()
  }
  const n = typeof v === 'number' ? v : /^\s*[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?\s*$/i.test(v) ? Number(v) : Number.NaN
  if (Number.isNaN(n)) throw refus()
  if (/^(DOUBLE|FLOAT|REAL)$/.test(nom)) return n
  if (/^(INT|INTEGER|BIGINT|SMALLINT|TINYINT|LONG)$/.test(nom)) {
    if (typeof v === 'string' && !Number.isInteger(n)) throw refus()
    return Math.trunc(n)
  }
  if (/^(NUMBER|DECIMAL|NUMERIC)$/.test(nom)) {
    const p = 10 ** Number(m?.[3] ?? 0)
    return Math.round(n * p) / p
  }
  throw new Error(`Type inconnu dans la simulation : ${type}.`)
}

function valide(iso: string): Date {
  const d = new Date(`${iso}T00:00:00Z`)
  return Number.isNaN(d.getTime()) ? new Date(0) : d
}

const essayer = (v: Cellule, type: string) => { try { return convertir(v, type) } catch (e) { if (/Type inconnu/.test((e as Error).message)) throw e; return null } }

/** À appeler à chaque ouverture : SQLite n'enregistre pas les fonctions dans le fichier de la base. */
export function installer(db: Database) {
  const f = (nom: string, g: (...a: never[]) => unknown) => db.create_function(nom, g as never)
  f('_cast', (v: Cellule, t: string) => convertir(v, t))
  f('_try_cast', (v: Cellule, t: string) => essayer(v, t))
  f('to_date', (v: Cellule) => convertir(v, 'DATE'))
  f('try_to_date', (v: Cellule) => essayer(v, 'DATE'))
  f('nvl', (a: Cellule, b: Cellule) => a ?? b)
  f('try_divide', (a: number | null, b: number | null) => (a === null || !b ? null : a / b))
  f('year', (d: Cellule) => (d === null ? null : Number(String(d).slice(0, 4))))
  f('month', (d: Cellule) => (d === null ? null : Number(String(d).slice(5, 7))))
  // create_aggregate manque dans les types de sql.js.
  ;(db as unknown as { create_aggregate: (nom: string, f: object) => void }).create_aggregate('count_if', { init: () => 0, step: (n: number, v: Cellule) => n + (v ? 1 : 0), finalize: (n: number) => n })
}

export function preparerCompte(db: Database, fichiers: Record<string, string>) {
  db.run(`CREATE TABLE _etat (objet TEXT, nom TEXT, propriete TEXT, valeur TEXT);
    CREATE TABLE _streams (nom TEXT COLLATE NOCASE, source TEXT COLLATE NOCASE);
    CREATE TABLE _taches (nom TEXT COLLATE NOCASE, etat TEXT, flux TEXT, code TEXT);
    CREATE TABLE _fichiers (nom TEXT, contenu TEXT)`)
  for (const [nom, contenu] of Object.entries(fichiers)) db.run('INSERT INTO _fichiers VALUES (?, ?)', [nom, contenu])
}

function interroger(db: Database, sql: string, params: Cellule[] = []): Resultat {
  let r: Resultat = { colonnes: [], lignes: [] }
  const st = db.prepare(sql)
  try {
    st.bind(params)
    const lignes: Cellule[][] = []
    while (st.step()) lignes.push(st.get() as Cellule[])
    const colonnes = st.getColumnNames()
    if (colonnes.length) r = { colonnes, lignes }
  } finally {
    st.free()
  }
  return r
}

const colonnes = (db: Database, table: string) => {
  const c = interroger(db, 'SELECT name FROM pragma_table_info(?)', [table]).lignes.map((l) => String(l[0]))
  if (!c.length) throw new Error(`no such table: ${table}`)
  return c
}
const noter = (db: Database, objet: string, nom: string, props: Record<string, string>) => {
  db.run('DELETE FROM _etat WHERE objet = ? AND nom = ?', [objet, nom.toUpperCase()])
  for (const [k, v] of Object.entries({ EXISTE: 'OUI', ...props })) db.run('INSERT INTO _etat VALUES (?, ?, ?, ?)', [objet, nom.toUpperCase(), k, v])
}
const existe = (db: Database, objet: string, nom: string) => interroger(db, 'SELECT 1 FROM _etat WHERE objet = ? AND nom = ?', [objet, nom.toUpperCase()]).lignes.length > 0

/** Lit « CLE = valeur » dans une définition d'objet. */
function options(texte: string): Record<string, string> {
  const r: Record<string, string> = {}
  for (const m of texte.matchAll(/([A-Z_]+)\s*=\s*('(?:[^']|'')*'|[\w-]+)/gi)) r[m[1].toUpperCase()] = m[2].replace(/^'|'$/g, '').toUpperCase()
  return r
}

function lireCsv(texte: string, guillemet: string): string[][] {
  return texte.trim().split('\n').map((ligne) => {
    const r: string[] = ['']
    let dedans = false
    for (const c of ligne) {
      if (guillemet && c === guillemet) dedans = !dedans
      else if (c === ',' && !dedans) r.push('')
      else r[r.length - 1] += c
    }
    return r
  })
}

function copier(db: Database, texte: string): Resultat {
  const m = texte.match(/^COPY\s+INTO\s+(\w+)\s+FROM\s+@(\w+)(?:\/([\w./-]+))?\s*([\s\S]*)$/i)
  if (!m) throw new Error('La forme attendue est : COPY INTO table FROM @stage/fichier.csv FILE_FORMAT = (FORMAT_NAME = mon_format).')
  const [, table, stage, fichier, reste] = m
  if (!existe(db, 'STAGE', stage)) throw new Error(`Le stage « ${stage} » n’existe pas. Crée-le avec CREATE STAGE.`)
  if (!fichier) throw new Error('Précise le fichier : @stage/fichier.csv. Sans lui, Snowflake chargerait tous les fichiers du stage dans la même table.')
  const contenu = interroger(db, 'SELECT contenu FROM _fichiers WHERE nom = ?', [fichier]).lignes[0]?.[0]
  if (contenu === undefined) throw new Error(`Le fichier « ${fichier} » n’est pas dans le stage. Vérifie avec LIST @${stage}.`)
  let opt = options(reste)
  if (opt.FORMAT_NAME) {
    if (!existe(db, 'FILE FORMAT', opt.FORMAT_NAME)) throw new Error(`Le format « ${opt.FORMAT_NAME} » n’existe pas. Crée-le avec CREATE FILE FORMAT.`)
    opt = { ...Object.fromEntries(interroger(db, "SELECT propriete, valeur FROM _etat WHERE objet = 'FILE FORMAT' AND nom = ?", [opt.FORMAT_NAME]).lignes as [string, string][]), ...opt }
  }
  const cols = interroger(db, 'SELECT name, type FROM pragma_table_info(?)', [table]).lignes as [string, string][]
  if (!cols.length) throw new Error(`no such table: ${table}`)
  const lignes = lireCsv(String(contenu), opt.FIELD_OPTIONALLY_ENCLOSED_BY ?? '').slice(Number(opt.SKIP_HEADER ?? 0))
  const st = db.prepare(`INSERT INTO ${table} VALUES (${cols.map(() => '?').join(',')})`)
  try {
    lignes.forEach((l, i) => {
      if (l.length !== cols.length) throw new Error(`Ligne ${i + 1} : ${l.length} champs pour ${cols.length} colonnes. Une virgule est peut-être à l’intérieur d’un texte entre guillemets : regarde FIELD_OPTIONALLY_ENCLOSED_BY.`)
      st.run(l.map((v, k) => {
        if (v === '') return null
        try {
          return convertir(v, (cols[k][1] || 'VARCHAR').replace(/\s/g, ''))
        } catch {
          throw new Error(`« ${v} » n’est pas une valeur ${cols[k][1]} pour la colonne ${cols[k][0]}.${i === 0 ? ' C’est l’en-tête du fichier ? Regarde SKIP_HEADER.' : ''}`)
        }
      }))
    })
  } finally {
    st.free()
  }
  return { colonnes: ['file', 'status', 'rows_loaded'], lignes: [[fichier, 'LOADED', lignes.length]] }
}

function creerStream(db: Database, nom: string, table: string) {
  const cols = colonnes(db, table)
  const val = (x: 'NEW' | 'OLD') => cols.map((c) => `${x}."${c}"`).join(', ')
  const ajout = (x: 'NEW' | 'OLD', a: string, maj: string) => `INSERT INTO "${nom}" VALUES (${val(x)}, '${a}', '${maj}');`
  db.run(`DROP TABLE IF EXISTS "${nom}"; DROP TRIGGER IF EXISTS "_${nom}_i"; DROP TRIGGER IF EXISTS "_${nom}_u"; DROP TRIGGER IF EXISTS "_${nom}_d";
    CREATE TABLE "${nom}" AS SELECT *, 'INSERT' AS "METADATA$ACTION", 'FALSE' AS "METADATA$ISUPDATE" FROM "${table}" WHERE 0;
    CREATE TRIGGER "_${nom}_i" AFTER INSERT ON "${table}" BEGIN ${ajout('NEW', 'INSERT', 'FALSE')} END;
    CREATE TRIGGER "_${nom}_u" AFTER UPDATE ON "${table}" BEGIN ${ajout('OLD', 'DELETE', 'TRUE')} ${ajout('NEW', 'INSERT', 'TRUE')} END;
    CREATE TRIGGER "_${nom}_d" AFTER DELETE ON "${table}" BEGIN ${ajout('OLD', 'DELETE', 'FALSE')} END;
    DELETE FROM _streams WHERE nom = '${nom}'; INSERT INTO _streams VALUES ('${nom}', '${table}')`)
  noter(db, 'STREAM', nom, { SOURCE: table.toUpperCase() })
}

function fusionner(db: Database, j: Jeton[]) {
  const forme = 'La forme attendue est : MERGE INTO cible USING source ON condition WHEN MATCHED THEN UPDATE SET … WHEN NOT MATCHED THEN INSERT (…) VALUES (…).'
  const iu = trouver(j, ['USING']), io = trouver(j, ['ON'], iu), iw = trouver(j, ['WHEN'], io)
  if (iu < 0 || io < 0 || iw < 0) throw new Error(forme)
  const cible = j.slice(trouver(j, ['INTO']) + 1, iu).filter((x) => x.t !== 'vide' && !est(x, 'AS'))
  const table = cible[0].v, t = cible[1]?.v ?? table
  const src = j.slice(iu + 1, io)
  const debut = src.findIndex((x) => x.t !== 'vide')
  const sous = signe(src[debut], '(')
  const fin = sous ? fermante(src, debut) : debut
  const corps = sous ? ecrire(src.slice(debut + 1, fin)) : `SELECT * FROM ${src[debut].v}`
  const reste = src.slice(fin + 1).filter((x) => x.t !== 'vide' && !est(x, 'AS'))
  const a = reste[0]?.v ?? (sous ? 'src' : src[debut].v)
  const cond = ecrire(j.slice(io + 1, iw))
  db.run('DROP TABLE IF EXISTS _src; DROP TABLE IF EXISTS _nouvelles')
  db.run(`CREATE TEMP TABLE _src AS ${corps}`)
  const vise = `FROM _src AS ${a} WHERE `
  const paire = `EXISTS (SELECT 1 FROM ${table} AS ${t} WHERE ${cond})`
  db.run(`CREATE TEMP TABLE _nouvelles AS SELECT ${a}.rowid AS id ${vise} NOT ${paire}`)
  const doubles = interroger(db, `SELECT COUNT(*) FROM (SELECT ${t}.rowid FROM ${table} AS ${t} JOIN _src AS ${a} ON ${cond} GROUP BY ${t}.rowid HAVING COUNT(*) > 1)`).lignes[0][0]
  if (doubles) throw new Error('Plusieurs lignes de la source correspondent à la même ligne cible. Dédoublonne la source avant le MERGE.')
  let vus = 0, inserees = 0, modifiees = 0
  for (let i = iw; i >= 0;) {
    const suivant = trouver(j, ['WHEN'], i + 1)
    const b = j.slice(i, suivant < 0 ? undefined : suivant)
    const th = trouver(b, ['THEN'])
    if (th < 0) throw new Error('Il manque THEN après WHEN MATCHED ou WHEN NOT MATCHED.')
    const non = trouver(b, ['NOT', 'MATCHED']) >= 0 && trouver(b, ['NOT', 'MATCHED']) < th
    const et = trouver(b, ['AND'])
    const filtre = et >= 0 && et < th ? ` AND (${ecrire(b.slice(et + 1, th))})` : ''
    const action = b.slice(th + 1)
    if (non) {
      const v = trouver(action, ['VALUES'])
      if (trouver(action, ['INSERT']) < 0 || v < 0) throw new Error('WHEN NOT MATCHED ne peut qu’insérer : THEN INSERT (colonnes) VALUES (valeurs).')
      const cols = ecrire(action.slice(trouver(action, ['INSERT']) + 1, v))
      const o = plein(action, v, 1)
      const vals = ecrire(action.slice(o + 1, fermante(action, o)))
      db.run(`INSERT INTO ${table} ${cols} SELECT ${vals} ${vise} ${a}.rowid IN (SELECT id FROM _nouvelles)${filtre}`)
      inserees += db.getRowsModified()
    } else if (trouver(action, ['DELETE']) >= 0) {
      db.run(`DELETE FROM ${table} WHERE rowid IN (SELECT ${t}.rowid FROM ${table} AS ${t} JOIN _src AS ${a} ON ${cond} WHERE 1${filtre})`)
    } else {
      const set = trouver(action, ['SET'])
      if (set < 0) throw new Error('WHEN MATCHED attend THEN UPDATE SET colonne = valeur, ou THEN DELETE.')
      // SQLite refuse un alias devant la colonne modifiée : tgt.status = … devient status = …
      const maj = action.slice(set + 1)
      let p = 0, tete = true
      const net: Jeton[] = []
      for (let k = 0; k < maj.length; k++) {
        const x = maj[k]
        if (signe(x, '(')) p++
        if (signe(x, ')')) p--
        if (tete && x.t === 'mot' && x.v.toLowerCase() === t.toLowerCase() && signe(maj[k + 1], '.')) { k++; continue }
        net.push(x)
        if (x.t !== 'vide') tete = p === 0 && signe(x, ',')
      }
      db.run(`UPDATE ${table} AS ${t} SET ${ecrire(net)} FROM _src AS ${a} WHERE ${cond}${filtre}`)
      modifiees += db.getRowsModified()
    }
    vus++
    i = suivant
  }
  if (!vus) throw new Error(forme)
  return { colonnes: ['rows_inserted', 'rows_updated'], lignes: [[inserees, modifiees]] }
}

function lancerTaches(db: Database) {
  for (const [, flux, code] of interroger(db, "SELECT nom, flux, code FROM _taches WHERE etat = 'STARTED'").lignes as [string, string, string][]) {
    if (flux && !interroger(db, `SELECT 1 FROM "${flux}" LIMIT 1`).lignes.length) continue
    if (flux) instruction(db, lire(code), 'snowflake')
  }
}

const vide: Resultat = { colonnes: [], lignes: [] }

function instruction(db: Database, brut: Jeton[], dialecte: Dialecte): Resultat {
  const j = traduire(brut)
  while (j[0]?.t === 'vide') j.shift()
  const texte = ecrire(j)
  const m = (re: RegExp) => texte.match(re)
  let r = vide
  let x: RegExpMatchArray | null
  const seulement = (d: Dialecte, quoi: string) => { if (dialecte !== d) throw new Error(`${quoi} est propre à ${d === 'snowflake' ? 'Snowflake' : 'Databricks'}.`) }

  if (/^MERGE\b/i.test(texte)) r = fusionner(db, j)
  else if (/^COPY\b/i.test(texte)) { seulement('snowflake', 'COPY INTO depuis un stage'); r = copier(db, texte.replaceAll('*1.0/', '/')) }
  else if ((x = m(/^CREATE\s+(OR\s+REPLACE\s+)?STREAM\s+(?:IF\s+NOT\s+EXISTS\s+)?(\w+)\s+ON\s+TABLE\s+(\w+)$/i))) { seulement('snowflake', 'STREAM'); creerStream(db, x[2].toLowerCase(), x[3].toLowerCase()) }
  else if (/^CREATE\b.*\bSTREAM\b/i.test(texte)) throw new Error('La forme attendue est : CREATE OR REPLACE STREAM nom ON TABLE table.')
  else if ((x = m(/^CREATE\s+(?:OR\s+REPLACE\s+)?TASK\s+(?:IF\s+NOT\s+EXISTS\s+)?(\w+)\b/i))) {
    seulement('snowflake', 'TASK')
    const as = trouver(j, ['AS'])
    if (as < 0) throw new Error('Une Task se termine par AS, suivi de l’instruction SQL à exécuter.')
    const tete = ecrire(j.slice(0, as))
    const opt = options(tete)
    const flux = tete.match(/SYSTEM\$STREAM_HAS_DATA\s*\(\s*'(?:\w+\.)*(\w+)'\s*\)/i)?.[1].toLowerCase()
    if (!flux && !opt.SCHEDULE) throw new Error('Quand la Task doit-elle partir ? Ajoute WHEN SYSTEM$STREAM_HAS_DATA(\'…\') ou SCHEDULE.')
    if (flux && !interroger(db, 'SELECT 1 FROM _streams WHERE nom = ?', [flux]).lignes.length) throw new Error(`Le stream « ${flux} » n’existe pas.`)
    db.run('DELETE FROM _taches WHERE nom = ?', [x[1]])
    db.run('INSERT INTO _taches VALUES (?, ?, ?, ?)', [x[1].toLowerCase(), 'SUSPENDED', flux ?? null, ecrire(j.slice(as + 1))])
    noter(db, 'TASK', x[1], { ...(opt.WAREHOUSE && { WAREHOUSE: opt.WAREHOUSE }), ...(flux && { WHEN: flux.toUpperCase() }) })
  } else if ((x = m(/^ALTER\s+TASK\s+(?:IF\s+EXISTS\s+)?(\w+)\s+(RESUME|SUSPEND)$/i))) {
    db.run('UPDATE _taches SET etat = ? WHERE nom = ?', [/resume/i.test(x[2]) ? 'STARTED' : 'SUSPENDED', x[1]])
    if (!db.getRowsModified()) throw new Error(`La Task « ${x[1]} » n’existe pas.`)
  } else if ((x = m(/^EXECUTE\s+TASK\s+(\w+)$/i))) {
    const code = interroger(db, 'SELECT code FROM _taches WHERE nom = ?', [x[1]]).lignes[0]?.[0]
    if (code === undefined) throw new Error(`La Task « ${x[1]} » n’existe pas.`)
    instruction(db, lire(String(code)), dialecte)
  } else if ((x = m(/^CREATE\s+(?:OR\s+REPLACE\s+)?DYNAMIC\s+TABLE\s+(\w+)\b/i))) {
    seulement('snowflake', 'DYNAMIC TABLE')
    const as = trouver(j, ['AS'])
    if (as < 0) throw new Error('Une Dynamic Table se termine par AS, suivi du SELECT qui décrit le résultat.')
    const opt = options(ecrire(j.slice(0, as)))
    for (const o of ['TARGET_LAG', 'WAREHOUSE']) if (!opt[o]) throw new Error(`${o} est obligatoire dans une Dynamic Table.`)
    db.run(`DROP VIEW IF EXISTS ${x[1]}`)
    db.run(`CREATE VIEW ${x[1]} AS ${ecrire(j.slice(as + 1))}`)
    interroger(db, `SELECT * FROM ${x[1]} LIMIT 1`)
    noter(db, 'DYNAMIC TABLE', x[1], { TARGET_LAG: opt.TARGET_LAG, WAREHOUSE: opt.WAREHOUSE })
  } else if ((x = m(/^CREATE\s+(?:OR\s+REPLACE\s+)?(WAREHOUSE|DATABASE|SCHEMA|STAGE|FILE\s+FORMAT|ROLE|CATALOG)\s+(?:IF\s+NOT\s+EXISTS\s+)?((?:\w+\.)*\w+)([\s\S]*)$/i))) {
    noter(db, x[1].toUpperCase().replace(/\s+/g, ' '), x[2].split('.').at(-1)!, options(x[3]))
  } else if ((x = m(/^GRANT\s+([\s\S]+?)\s+ON\s+([\s\S]+?)\s+TO\s+(?:ROLE\s+)?(\w+)$/i))) {
    if (dialecte === 'snowflake' && !existe(db, 'ROLE', x[3])) throw new Error(`Le rôle « ${x[3]} » n’existe pas. Crée-le avec CREATE ROLE.`)
    const cible = x[2].toUpperCase().replace(/\s+/g, ' ').replace(/(\w+\.)+(?=\w+$)/, '')
    for (const p of x[1].split(',')) db.run("INSERT INTO _etat VALUES ('GRANT', ?, ?, ?)", [x[3].toUpperCase(), p.trim().toUpperCase(), cible])
  } else if (/^USE\b/i.test(texte)) {
    if ((x = m(/^USE\s+(WAREHOUSE|DATABASE|SCHEMA|ROLE)\s+(\w+)$/i))) db.run("DELETE FROM _etat WHERE objet = 'USE' AND nom = ?1", [x[1].toUpperCase()]), db.run("INSERT INTO _etat VALUES ('USE', ?, 'ACTIF', ?)", [x[1].toUpperCase(), x[2].toUpperCase()])
  } else if (/^SHOW\s+TABLES/i.test(texte)) r = interroger(db, "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_%' ESCAPE '\\' AND name NOT IN (SELECT nom FROM _streams) ORDER BY name")
  else if (/^LIST\b/i.test(texte)) r = interroger(db, 'SELECT nom AS name, length(contenu) AS size FROM _fichiers ORDER BY nom')
  else if ((x = m(/^DESC(?:RIBE)?\s+(?:TABLE\s+)?(\w+)$/i))) { colonnes(db, x[1]); r = interroger(db, 'SELECT name, type FROM pragma_table_info(?)', [x[1]]) }
  else if (/^(SHOW|DESC|DESCRIBE|OPTIMIZE|VACUUM|REVOKE|ALTER\s+(WAREHOUSE|SESSION))\b/i.test(texte)) throw new Error('Cette commande n’est pas simulée ici. Elle fonctionne dans le vrai service.')
  else if ((x = m(/^CREATE\s+(OR\s+REPLACE\s+)?(?:TEMP(?:ORARY)?\s+)?TABLE\s+(IF\s+NOT\s+EXISTS\s+)?(\w+)([\s\S]*)$/i))) {
    const suite = x[4].replace(/\bUSING\s+DELTA\b/i, '').trim()
    const as = suite.match(/^AS\b([\s\S]*)$/i)
    if (as && x[1]) {
      db.run(`DROP TABLE IF EXISTS _tampon; CREATE TABLE _tampon AS ${as[1]}`)
      db.run(`DROP TABLE IF EXISTS ${x[3]}; ALTER TABLE _tampon RENAME TO ${x[3]}`)
    } else {
      if (x[1]) db.run(`DROP TABLE IF EXISTS ${x[3]}`)
      db.run(`CREATE TABLE ${x[2] ?? ''}${x[3]} ${suite}`)
    }
  } else if ((x = m(/^CREATE\s+OR\s+REPLACE\s+(?:TEMP(?:ORARY)?\s+)?VIEW\s+(\w+)([\s\S]*)$/i))) {
    db.run(`DROP VIEW IF EXISTS ${x[1]}`)
    db.run(`CREATE VIEW ${x[1]}${x[2]}`)
  } else r = interroger(db, texte)

  // Une écriture qui lit un stream le consomme ; un simple SELECT, non.
  if (/^(MERGE|INSERT|UPDATE|DELETE|CREATE\s+(OR\s+REPLACE\s+)?TABLE)\b/i.test(texte)) {
    for (const [flux] of interroger(db, 'SELECT nom FROM _streams').lignes) {
      if (new RegExp(`\\b(FROM|JOIN|USING)\\s+${flux}\\b`, 'i').test(texte)) db.run(`DELETE FROM "${flux}"`)
    }
  }
  return r
}

/** Exécute un script et renvoie le dernier résultat qui a des lignes. */
export function executerDialecte(db: Database, code: string, dialecte: Dialecte): Resultat {
  let dernier = vide
  for (const j of decouper(code)) {
    // Une instruction réussit en entier ou ne change rien.
    db.run('SAVEPOINT etape')
    let r: Resultat
    try {
      r = instruction(db, j, dialecte)
    } catch (e) {
      db.run('ROLLBACK TO etape; RELEASE etape')
      throw e
    }
    db.run('RELEASE etape')
    if (r.colonnes.length) dernier = r
    lancerTaches(db)
  }
  return dernier
}
