import { globSync, readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { parse } from 'yaml'
import { validerFichier, type Exercice, type Td } from '../src/contenu/schema.ts'
import { ligneFautive, verifierMongo } from '../src/moteurs/mongo.ts'

const tds = globSync('../content/**/td-*.yaml').map((f) => validerFichier(f, parse(readFileSync(f, 'utf8'))) as Td).filter((t) => t.langage === 'mongo')
const exercices: [string, Exercice][] = tds.flatMap((t) => [
  ...t.parties.flatMap((p) => p.questions).filter((q) => q.code).map((q): [string, Exercice] => [`${t.id} ${q.num}`, q.code!]),
  ...t.morceaux.flatMap((m): [string, Exercice][] => [[`${m.id} écrire`, m.ecrire], [`${m.id} refaire`, m.refaire]]),
])
const reussi = (code: string, e: Exercice) => { const r = verifierMongo(code, e); return !r.erreur && r.tests.length > 0 && r.tests.every((t) => t.juste) }
const ex = (nom: string) => exercices.find(([n]) => n === nom)![1]
const essai = (code: string, solution: string, jeu = 'mflix') => verifierMongo(code, { jeu, solution, verif: { tests: [{ nom: 't', appel: '_', attendu: '=' }] } })

describe('solutions MongoDB', () => {
  it.each(exercices)('%s : la solution passe, le code de départ non', (_, e) => {
    const r = verifierMongo(e.solution, e)
    expect(r.erreur).toBeNull()
    expect(r.tests.filter((t) => !t.juste)).toEqual([])
    expect(r.tests.length).toBeGreaterThan(0)
    // Un résultat vide laisserait passer presque n'importe quel filtre.
    expect(r.sortie).not.toBe('[]')
    expect(reussi(e.depart, e)).toBe(false)
  })
  it.each(tds.flatMap((t) => t.morceaux).map((m) => [m.id, m] as const))('%s : trous et lignes correspondent à la solution', (_, m) => {
    for (const passe of m.trous) {
      let pos = 0
      for (const mot of passe) {
        const i = m.ecrire.solution.indexOf(mot, pos)
        expect(i, `« ${mot} »`).toBeGreaterThanOrEqual(0)
        pos = i + mot.length
      }
    }
    const vues = m.lignes.flatMap(({ l }) => (Array.isArray(l) ? Array.from({ length: l[1] - l[0] + 1 }, (_, i) => l[0] + i) : [l]))
    expect(vues).toEqual(Array.from({ length: m.ecrire.solution.trimEnd().split('\n').length }, (_, i) => i + 1))
    for (const p of m.pieges) expect(m.ecrire.solution, p.alors).not.toMatch(new RegExp(p.si, 'i'))
    expect(m.predire.choix.filter((c) => c.juste)).toHaveLength(1)
  })
})

describe('autres solutions justes, et fautes courantes', () => {
  it.each([
    ['mongo-tp1 Q2', 'db.movies.find({ $and: [{ genres: { $in: ["Drama"] } }, { "imdb.rating": { $gte: 8 } }] }).toArray()'],
    ['mongo-tp1 Q2', 'db.movies.aggregate([{ $match: { genres: "Drama", "imdb.rating": { $gte: 8 } } }])'],
    ['mongo-tp1 Q4', 'db.movies.find({ $and: [{ genres: "Action" }, { genres: "Adventure" }] })'],
    ['mongo-find écrire', 'use sample_mflix\ndb.movies.find({ $or: [{ genres: "Drama" }, { genres: "Sci-Fi" }], year: { $gte: 2001 }, "imdb.votes": { $gte: 1e4 }, "imdb.rating": { $gte: 7.5 } }, { title: 1, year: 1, genres: 1, imdb: 1, _id: 0 }).limit(15).sort({ "imdb.rating": -1 })'],
    ['mongo-unwind écrire', 'db.movies.aggregate([{ $unwind: "$genres" }, { $match: { "imdb.votes": { $gte: 5000 } } }, { $group: { _id: "$genres", votes: { $avg: "$imdb.votes" }, moyenne: { $avg: "$imdb.rating" }, nb: { $count: {} } } }, { $match: { moyenne: { $gte: 7 } } }, { $sort: { moyenne: -1 } }])'],
    ['mongo-index écrire', 'db.movies.createIndex({ genres: -1, year: 1, "imdb.rating": -1 })'],
    ['tp1-mongo Q7', 'db.movies.find({ $and: [{ genres: "Action" }, { genres: "Adventure" }] })'],
    ['tp1-mongo Q23', 'db.movies.updateMany({ year: { $lte: 1991 } }, { $set: { ancien: true } })'],
    ['tp1-mongo Q28', 'db.movies.aggregate([{ $unwind: "$year" }, { $match: { "imdb.rating": { $gte: 7 } } }, { $group: { _id: "$year", moyenne: { $avg: "$imdb.rating" } } }, { $sort: { moyenne: -1 } }])'],
    ['mongo-crud écrire', 'db.movies.deleteOne({ _id: "m002" })\ndb.movies.insertMany([{ _id: "n1", title: "Nouveau départ", year: 2000, imdb: { votes: 15 }, director: "Agnès Roche" }])\ndb.movies.updateMany({ year: { $in: [1990, 1991] } }, { $set: { ancien: true } })'],
    ['mongo-imbrique refaire', 'db.movies.find({ cast: { $exists: 0 }, year: { $lt: 2000 }, $or: [{ genres: "Drama" }, { genres: "Comedy" }] }, { title: 1, year: 1, "imdb.votes": 1, _id: 0 }).sort({ year: 1, "imdb.votes": -1 })'],
  ])('%s accepte une variante', (nom, code) => expect(reussi(code, ex(nom))).toBe(true))

  it.each([
    ['mongo-index écrire', 'db.movies.createIndex({ genres: 1, "imdb.rating": 1, year: -1 })'],
    ['mongo-index écrire', 'db.movies.createIndex({ genres: 1, year: -1 })'],
    ['mongo-schema écrire', ex('mongo-schema écrire').solution.replace('"number"', '"double"')],
    ['mongo-schema écrire', ex('mongo-schema écrire').solution.replace('"title", ', '')],
    ['mongo-find écrire', ex('mongo-find écrire').solution.replace('$gt: 2000', '$gte: 1999')],
    ['mongo-find écrire', ex('mongo-find écrire').solution.replace('-1', '1')],
    ['tp1-mongo Q7', 'db.movies.find({ genres: { $in: ["Action", "Adventure"] } })'],
    ['tp1-mongo Q7', 'db.movies.find({ genres: "Action", genres: "Adventure" })'],
    ['tp1-mongo Q4', 'db.movies.find({ year: "1995" })'],
    ['tp1-mongo Q9', 'db.movies.find({ title: 1, year: 1, genres: 1 })'],
    ['tp1-mongo Q23', 'db.movies.updateOne({ year: { $lt: 1992 } }, { $set: { ancien: true } })'],
    ['tp1-mongo Q24', 'db.movies.deleteOne({})'],
    ['tp1-mongo Q28', 'db.movies.aggregate([{ $group: { _id: "$year", moyenne: { $avg: "$imdb.rating" } } }, { $match: { moyenne: { $gte: 7 } } }, { $sort: { moyenne: -1 } }])'],
    ['tp1-mongo Q29', 'db.movies.aggregate([{ $group: { _id: "$genres", nb: { $sum: 1 } } }])'],
    ['tp1-mongo Q31', 'db.movies.aggregate([{ $unwind: "$genres" }, { $match: { nb: { $gte: 100 } } }, { $group: { _id: "$genres", nb: { $sum: 1 } } }])'],
    ['tp1-mongo Section 2.6', ex('tp1-mongo Section 2.6').solution.replace(', minimum: 1888', '')],
    ['tp1-mongo Section 2.6', ex('tp1-mongo Section 2.6').solution.replace('"year", ', '')],
    ['mongo-crud écrire', ex('mongo-crud écrire').solution.replace('updateMany', 'updateOne')],
    ['mongo-crud écrire', ex('mongo-crud écrire').solution.replace('$inc: { "imdb.votes": 5 }', '$set: { "imdb.votes": 5 }')],
    ['mongo-crud refaire', ex('mongo-crud refaire').solution.replace('deleteMany', 'deleteOne')],
    ['mongo-imbrique écrire', ex('mongo-imbrique écrire').solution.replace('    directors: { $exists: true }\n', '')],
    ['mongo-imbrique écrire', ex('mongo-imbrique écrire').solution.replace('"imdb.rating": 1', 'imdb: 1')],
    ['mongo-avant-apres écrire', ex('mongo-avant-apres écrire').solution.replace('  { $match: { "imdb.rating": { $gte: 6 } } },\n', '')],
    ['mongo-avant-apres écrire', ex('mongo-avant-apres écrire').solution.replace('  { $match: { nb: { $gte: 80 } } },\n', '')],
  ])('%s refuse une erreur', (nom, code) => expect(reussi(code, ex(nom))).toBe(false))

  it.each([
    ['db.movies.find({ imdb.rating: 8 })', 'guillemets'],
    ['db.movies.find({ genre: "Drama" })', 'nom de champ'],
    ['db.movies.find({ genres: "Drama" }, { title: 1 })', '_id: 0'],
    ['db.movies.aggregate([{ group: { _id: "$year" } }])', '$group'],
    ['db.movies.aggregate([{ $group: { year: "$year" } }])', '_id'],
    ['db.movies.find({ genres: { $inn: ["Drama"] } })', 'orthographe'],
    ['db.movies.find({ genres: Drama })', 'guillemets'],
    ['db.movies.updateOne({ title: "x" }, { year: 3 })', '$set'],
    ['const r = db.movies.find({ genres: "Drama" })', 'variable'],
  ])('%s : le conseil parle de %s', (code, mot) => {
    const r = essai(code, 'db.movies.find({ genres: "Drama" }, { _id: 0, title: 1 })')
    expect(`${r.erreur?.conseil ?? ''}${r.tests[0]?.indice ?? ''}`).toContain(mot)
  })
  it('donne la ligne d’une erreur de syntaxe', () => {
    expect(ligneFautive('db.movies.find({\n  year: 2000\n  genres: "Drama"\n})')).toBe(2)
  })
  it('imite les écritures de MongoDB', () => {
    const code = 'db.e.insertMany([{ n: "A", v: 1 }, { n: "B", v: 2 }]); db.e.updateMany({}, { $inc: { v: 10 } }); db.e.deleteOne({ n: "A" });\ndb.e.find({}, { _id: 0 })'
    expect(essai(code, '[{ n: "B", v: 12 }]', 'vide').tests[0].juste).toBe(true)
    expect(essai('db.e.insertOne({ _id: 1 }); db.e.insertOne({ _id: 1 })', '1', 'vide').erreur?.message).toContain('duplicate key')
    expect(essai('db.t.drop(); db.s.insertOne({ k: 1, x: "a" }); db.t.insertOne({ s: 1 }); db.t.aggregate([{ $lookup: { from: "s", localField: "s", foreignField: "k", as: "r" } }]).map((d) => d.r[0].x)', '["a"]', 'vide').tests[0].juste).toBe(true)
  })
  it.each([
    ['db.trips.distinct("usertype")', '["Customer", "Subscriber"]'],
    ['db.movies.distinct("genres").length', '6'],
    ['db.movies.distinct("imdb.rating", { year: 1800 })', '[]'],
    ['db.trips.estimatedDocumentCount()', '80'],
    ['show collections', '["movies"]'],
    ['db.movies.find().sort({ _id: 1 }).skip(2).limit(1).readPref("secondary").pretty().map((f) => f._id)', '["f03"]'],
    ['let n = 0; db.movies.find().forEach(() => n++); n', '60'],
    ['db.movies.find({ year: 1800 }).size()', '0'],
    ['db.movies.createIndex({ year: 1 }); db.movies.dropIndex("year_1"); db.movies.getIndexes().map((i) => i.name)', '["_id_"]'],
    ['ISODate("2026-01-04").getTime() === new Date(Date.UTC(2026, 0, 4)).getTime()', 'true'],
    ['String(ObjectId("572bb8222b288919b68abf82"))', '"572bb8222b288919b68abf82"'],
  ])('%s vaut %s', (code, attendu) => {
    const r = verifierMongo(code, { jeu: code.includes('trips') ? 'trips' : 'mflix', solution: '', verif: { tests: [{ nom: 't', appel: '_', attendu }] } })
    expect(r.erreur).toBeNull()
    expect(r.tests[0]).toMatchObject({ juste: true })
  })
  it('contrôle les autres types BSON', () => {
    const regle = 'db.createCollection("t", { validator: { $jsonSchema: { properties: { b: { bsonType: "bool" }, o: { bsonType: "objectId" }, n: { bsonType: ["null", "long"] } } } } });'
    expect(essai(`${regle} db.t.insertOne({ b: true, o: ObjectId(), n: null }).acknowledged`, 'true', 'vide').tests[0].juste).toBe(true)
    expect(essai(`${regle} db.t.insertOne({ b: 1 })`, '1', 'vide').erreur?.conseil).toContain('bool')
  })
  it.each([
    ['db.createCollection("t", { $jsonSchema: {} })', 'validator'],
    ['db.movies.distinct(year)', 'guillemets'],
    ['ObjectId("12")', 'entier'],
    ['db.movies.find("Drama")', 'accolades'],
    ['db.movies.find().sort({ year: "desc" })', 'croissant'],
    ['db.t.insertMany({ a: 1 })', 'crochets'],
    ['db.movies.find({}, { title: 1, year: 0 })', 'garder'],
  ])('%s : le conseil parle de %s', (code, mot) => expect(essai(code, '1').erreur?.conseil).toContain(mot))
  it('dit quelles valeurs sont fausses, et explique un appel impossible', () => {
    const s = 'db.movies.aggregate([{ $group: { _id: "$year", m: { $avg: "$runtime" } } }])'
    expect(essai(s.replace('$avg', '$max'), s).tests[0].indice).toContain('valeurs de m')
    const r = verifierMongo('1', { jeu: 'mflix', solution: '', verif: { tests: [{ nom: 't', appel: 'filmsDe(2000)', attendu: '1' }] } })
    expect(r.tests[0].erreur?.message).toContain('filmsDe')
    expect(verifierMongo('print("a", { b: 1 })', { jeu: 'vide', solution: '', verif: {} }).sortie).toBe('a { b: 1 }')
  })
  it('le worker répond, même en cas de panne', async () => {
    const envois: Record<string, unknown>[] = []
    vi.stubGlobal('self', { postMessage: (m: Record<string, unknown>) => envois.push(m) })
    await import('../src/moteurs/mongo.worker.ts')
    const envoyer = (self as unknown as { onmessage: (e: object) => void }).onmessage
    envoyer({ data: { id: 1, code: '1', ex: { jeu: 'vide', solution: '1', verif: {} } } })
    envoyer({ data: { id: 2, code: '1', ex: { jeu: 'vide', solution: '1', verif: { tests: [{ nom: 't', appel: '_', attendu: 'x y' }] } } } })
    vi.unstubAllGlobals()
    expect(envois.map((e) => Object.keys(e)[1])).toEqual(['pret', 'valeur', 'pret', 'panne'])
  })
})
