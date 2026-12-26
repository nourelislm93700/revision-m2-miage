import { globSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { loadPyodide, type PyodideAPI } from 'pyodide'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { validerFichier, type Exercice, type Td } from '../src/contenu/schema.ts'
import type { ResultatPython } from '../src/moteurs/client.ts'
import { bilanPython, mesurer, suivrePython } from './couverture.ts'

let py: PyodideAPI
beforeAll(async () => {
  py = await loadPyodide()
  for (const n of ['minispark', 'mini_mapreduce', 'mini_kafka', 'mini_dataframe', 'mini_flink', 'mini_keras', 'donnees', 'banc']) py.FS.writeFile(`${n}.py`, readFileSync(`src/moteurs/${n}.py`, 'utf8'))
  if (mesurer) suivrePython(py)
  py.runPython('import sys; sys.path.insert(0, "."); import donnees, banc, json')
  // Les mêmes paquets que ceux servis au navigateur.
  const dossier = resolve('public/moteurs/pyodide')
  const paquets: { url: string; pur: boolean }[] = JSON.parse(readFileSync(`${dossier}/paquets.json`, 'utf8'))
  await py.loadPackage(paquets.filter((p) => !p.pur).map((p) => resolve(dossier, p.url)), { messageCallback: () => {} })
  for (const p of paquets.filter((x) => x.pur)) py.unpackArchive(new Uint8Array(readFileSync(resolve(dossier, p.url))), 'wheel')
  for (const n of ['donnees_ml', 'outils_simules', 'donnees_graphe']) py.FS.writeFile(`${n}.py`, readFileSync(`src/moteurs/${n}.py`, 'utf8'))
}, 120_000)
afterAll(() => { if (mesurer) bilanPython(py, ['minispark.py', 'mini_mapreduce.py', 'mini_kafka.py', 'mini_dataframe.py', 'mini_flink.py', 'mini_keras.py', 'donnees.py', 'banc.py', 'donnees_ml.py', 'outils_simules.py', 'donnees_graphe.py']) })

function verifier(code: string, ex: Pick<Exercice, 'solution' | 'verif'> & { jeu?: string }): ResultatPython {
  py.globals.set('_demande', JSON.stringify({ code, solution: ex.solution, tests: ex.verif.tests ?? [], jeu: ex.jeu ?? 'spark' }))
  return JSON.parse(py.runPython('_d = json.loads(_demande); banc.verifier(_d["code"], _d["solution"], _d["tests"], _d["jeu"])'))
}

const tds = globSync('../content/**/td-*.yaml').map((f) => validerFichier(f, parse(readFileSync(f, 'utf8'))) as Td).filter((t) => t.langage === 'python')
const exercices: [string, Exercice][] = tds.flatMap((t) => [
  ...t.parties.flatMap((p) => p.questions).filter((q) => q.code).map((q): [string, Exercice] => [q.num, q.code!]),
  ...t.morceaux.flatMap((m): [string, Exercice][] => [[`${m.id} écrire`, m.ecrire], [`${m.id} refaire`, m.refaire]]),
])
const ex = (n: string) => exercices.find(([x]) => x === n)![1]

describe('solutions Python', () => {
  it.each(exercices)('%s : la solution passe tous les tests, avec un résultat non vide', (_, e) => {
    const r = verifier(e.solution, e)
    expect(r.erreur).toBeNull()
    expect(r.tests.length).toBeGreaterThan(0)
    expect(r.tests.filter((t) => !t.juste)).toEqual([])
    // Une comparaison avec la solution n'a de sens que si celle-ci renvoie quelque chose.
    e.verif.tests!.forEach((t, i) => t.attendu === 'solution' && expect(r.tests[i].attendu, t.nom).not.toMatch(/^(\[\]|\{\}|0|None)$/))
  })

  it('sum de Python sur une colonne : le conseil parle de F.sum', () => {
    const e = tds.flatMap((t) => t.morceaux).find((m) => m.id === 'sdf-ca')!.ecrire
    const r = verifier(e.solution.replaceAll('F.sum(MONTANT)', 'sum("quantite")'), e)
    expect(r.tests[0].erreur?.conseil).toContain('F.sum')
  })

  it.each(exercices)('%s : le code de départ ne passe pas', (_, e) => {
    const r = verifier(`${e.depart}pass`, e)
    expect(r.erreur !== null || r.tests.some((t) => !t.juste)).toBe(true)
  })

  it.each(tds.flatMap((t) => t.morceaux).map((m) => [m.id, m] as const))('%s : trous, lignes et pièges correspondent à la solution', (_, m) => {
    for (const passe of m.trous) {
      let pos = 0
      for (const mot of passe) {
        const i = m.ecrire.solution.indexOf(mot, pos)
        expect(i, `« ${mot} »`).toBeGreaterThanOrEqual(0)
        pos = i + mot.length
      }
    }
    const nb = m.ecrire.solution.trimEnd().split('\n').length
    const vues = m.lignes.flatMap(({ l }) => (Array.isArray(l) ? Array.from({ length: l[1] - l[0] + 1 }, (_, i) => l[0] + i) : [l]))
    expect(vues).toEqual(Array.from({ length: nb }, (_, i) => i + 1))
    for (const p of m.pieges) expect(m.ecrire.solution, p.alors).not.toMatch(new RegExp(p.si, 'i'))
    expect(m.predire.choix.filter((c) => c.juste)).toHaveLength(1)
  })
})

describe('simulation de Spark, comparée aux exemples du cours', () => {
  const essai = (code: string) => {
    py.globals.set('_c', code)
    return JSON.parse(py.runPython('banc.carnet_reinitialiser(); banc.carnet_executer(_c)')) as { sortie: string; jobs: { stages: number; taches: number }[]; erreur: { message: string; conseil: string } | null }
  }
  it('compte 1 job, 2 stages et 12 tâches (page 79)', () => {
    const r = essai('sc.parallelize(["a b"] * 8, 8).flatMap(str.split).map(lambda m: (m, 1)).reduceByKey(lambda a, b: a + b, 4).collect()')
    expect(r.jobs).toEqual([{ action: 'collect', stages: 2, taches: 12 }])
  })
  it('ne modifie pas une variable du driver (page 68)', () => {
    expect(essai('n = 0\ndef f(x):\n    global n\n    n += 1\nsc.parallelize(range(100)).foreach(f)\nprint(n)').sortie).toBe('0\n')
  })
  it('signale un fichier absent seulement à l’action (page 55)', () => {
    expect(essai('r = sc.textFile("absent.txt").map(len)').erreur).toBeNull()
    expect(essai('r = sc.textFile("absent.txt").map(len)\nr.count()').erreur!.message).toMatch(/does not exist/)
  })
  it('recalcule sans cache, mais pas avec (page 94)', () => {
    const code = (c: string) => `a = sc.accumulator(0)\ndef f(x):\n    a.add(1)\n    return x\nr = sc.parallelize(range(10), 2).map(f)${c}\nr.count(); r.count()\nprint(a.value)`
    expect(essai(code('')).sortie).toBe('20\n')
    expect(essai(code('.cache()')).sortie).toBe('10\n')
  })
  it('envoie moins de paires avec reduceByKey qu’avec groupByKey (page 82)', () => {
    const r = essai('p = sc.parallelize([("a", 1), ("b", 1)] * 20, 4)\np.groupByKey().count(); x = sc.paires_shuffle\np.reduceByKey(lambda a, b: a + b).count()\nprint(x, sc.paires_shuffle - x)')
    expect(r.sortie).toBe('40 8\n')
  })
  it('refuse un RDD dans une transformation (page 103)', () => {
    expect(essai('a = sc.parallelize([1]); b = sc.parallelize([2])\na.map(lambda x: b.count()).collect()').erreur!.message).toMatch(/Seul le driver/)
  })
})

describe('explications', () => {
  it('repère un return oublié, un collect de trop et une conversion oubliée', () => {
    const q = ex('Ex. 1, compter')
    expect(verifier('def compter_mots(lignes):\n    lignes.flatMap(mots)', q).tests[0].erreur!.conseil).toMatch(/return/)
    expect(verifier('def compter_mots(lignes):\n    return lignes.collect().map(mots)', q).tests[0].erreur!.conseil).toMatch(/liste Python/)
    const l = ex('Ex. 2, lecture')
    expect(verifier('def ma_lecture_ventes(sc):\n    return sc.textFile(chemin("ventes.csv")).map(lambda l: l.split(",")).map(lambda c: (int(c[0]),))', l).tests[0].erreur!.conseil).toMatch(/en-tête/)
  })
  it('donne la ligne d’une erreur de syntaxe', () => {
    expect(verifier('def f(:\n    pass', ex('Ex. 6')).erreur).toMatchObject({ type: 'SyntaxError', ligne: 1 })
  })
  it('accepte une autre solution correcte', () => {
    const r = verifier('def compter_mots(lignes):\n    from operator import add\n    return lignes.flatMap(lambda l: [(m, 1) for m in mots(l)]).groupByKey().mapValues(sum)', ex('Ex. 1, compter'))
    expect(r.tests.every((t) => t.juste)).toBe(true)
  })
})

describe('Labs de LLM', () => {
  const m = (id: string) => tds.flatMap((t) => t.morceaux).find((x) => x.id === id)!
  const reussi = (code: string, e: Exercice) => { const r = verifier(code, e); return !r.erreur && r.tests.every((t) => t.juste) }
  it('accepte une boucle et un cosinus calculé par scikit-learn', () => {
    expect(reussi('from sklearn.feature_extraction.text import TfidfVectorizer\nfrom sklearn.metrics.pairwise import cosine_similarity\ndef retrouver(question, docs, k=3):\n    v = TfidfVectorizer().fit(docs)\n    s = cosine_similarity(v.transform([question]), v.transform(docs))[0]\n    return sorted(((float(x), d) for x, d in zip(s, docs)), key=lambda t: -t[0])[:k]', m('lab1-recherche').ecrire)).toBe(true)
    expect(reussi('def similarites(E, q):\n    r = []\n    for l in E:\n        n = (l @ l) ** 0.5 * (q @ q) ** 0.5\n        r.append(l @ q / n if n else 0.0)\n    return r', m('lab1-cosinus').ecrire)).toBe(true)
  })
  it('accepte une boucle while pour découper, et une fonction max pour classer', () => {
    expect(reussi('def decouper(texte, taille=300, recouvre=0):\n    if recouvre >= taille: raise ValueError("non")\n    r, d = [], 0\n    while d < len(texte):\n        r.append(texte[d:d+taille])\n        d += taille - recouvre\n    return r', m('lab2-fixe').ecrire)).toBe(true)
    expect(reussi('def classer_documents(morceaux):\n    m = {}\n    for s, d in morceaux:\n        m[d] = max(s, m.get(d, s))\n    return sorted(m, key=m.get, reverse=True)', m('lab2-documents').ecrire)).toBe(true)
  })
  it.each([
    ['lab1-cosinus', 'where=normes > 0', 'where=normes >= 0'],
    ['lab1-cosinus', ' * np.linalg.norm(q)', ''],
    ['lab1-recherche', '-scores', 'scores'],
    ['lab1-recherche', 'encodeur.transform([question])', 'encodeur.fit_transform([question])'],
    ['lab1-prompt', 'start=1', 'start=0'],
    ['lab1-prompt', 'je ne sais pas', 'fais de ton mieux'],
    ['lab1-echecs', ' or scores[premier] == 0', ''],
    ['lab1-echecs', 'np.argmax(scores)', 'np.max(scores)'],
    ['lab2-fixe', 'pas = taille - recouvre', 'pas = taille'],
    ['lab2-fixe', 'recouvre >= taille', 'False'],
    ['lab2-paragraphes', '    if courant:\n        morceaux.append(courant)\n', ''],
    ['lab2-paragraphes', 'if courant and len(essai) > maxi', 'if courant and len(courant) + len(p) > maxi'],
    ['lab2-paragraphes', 'if courant and len(essai)', 'if len(essai)'],
    ['lab2-mesures', 'start=1', 'start=2'],
    ['lab2-mesures', 'classement[:k]', 'classement'],
    ['lab2-documents', '-m[0]', 'm[0]'],
    ['lab2-documents', 'if doc not in vus:', 'if True:'],
    ['lab2-reclasser', 'for t in candidats', 'for t in textes'],
    ['lab2-reclasser', '-c[1]', 'c[1]'],
    ['lab2-diagnostic', 'not any(', 'not all('],
    ['lab3-bm25', 'for mot in set(d))', 'for mot in d)'],
    ['lab3-bm25', '(n[mot] + 0.5)) + 1', '(n[mot] + 0.5) + 1)'],
    ['lab3-bm25', 'if mot in f:', 'if True:'],
    ['lab3-rrf', 'start=1', 'start=0'],
    ['lab3-rrf', 'scores.get(doc, 0) + ', ''],
    ['lab3-filtre', '< valeur', '<= valeur'],
    ['lab3-filtre', 'morceau.get(cle)', 'morceau[cle]'],
    ['lab3-sql', 'LEFT JOIN', 'JOIN'],
    ['lab3-sql', '1.0 * ', ''],
    ['lab3-routeur', 'IDENTIFIANT.search(question)', 'IDENTIFIANT.search(texte)'],
    ['lab3-routeur', 'question.lower()', 'question'],
    ['lab4-triplets', 'NB.contient, uri("produit", ref)', 'NB.contient, Literal(ref)'],
    ['lab4-triplets', ', datatype=XSD.date', ''],
    ['lab4-extraire', '\\| commande', '| commande'],
    ['lab4-sparql', '?c nb:contient ?p', '?x nb:contient ?p'],
    ['lab4-chemin', '^nb:modifie', 'nb:modifie'],
    ['lab4-chemin', '^nb:regit', 'nb:regit'],
    ['lab4-controle', ' && ?q != rdf:type', ''],
    ['kg-ancrer', 'if (n, RDF.type, None) in g:', 'if True:'],
    ['kg-ancrer', 'r"\\b" + re.escape(nom) + r"\\b"', 're.escape(nom)'],
    ['kg-elaguer', '(len(groupes[c]), str(c))', '(-len(groupes[c]), str(c))'],
    ['kg-elaguer', '[:maxi]', ''],
    ['kg-verbaliser', 'g.value(s, NB.vientDe)', 'g.value(o, NB.vientDe)'],
    ['kg-verbaliser', ' or court(x)', ''],
    ['kg-prompt', 'if not ancres:', 'if not phrases:'],
    ['kg-fraicheur', ' nb:statut "actuel" ;', ''],
    ['kg-verifier', 'any(sujet in p and affirmation in p for p in phrases)', 'sujet in texte and affirmation in texte'],
    ['lab4-controle', '{ ?x ?p ?o }\n          UNION\n', ''],
  ])('%s refuse « %s » remplacé par « %s »', (id, avant, apres) => {
    const e = m(id).ecrire
    expect(e.solution).toContain(avant)
    expect(reussi(e.solution.replace(avant, apres), e)).toBe(false)
  })
})

describe('TD CTAQ et SSI', () => {
  const ctM = (id: string) => tds.flatMap((t) => t.morceaux).find((x) => x.id === id)!
  const reussi = (code: string, e: Exercice) => { const r = verifier(code, e); return !r.erreur && r.tests.length > 0 && r.tests.every((t) => t.juste) }
  it.each([
    ['ct-allpairs', 'combinations(range(len(lig)), 2)', 'combinations(range(len(lig)), 1)'],
    ['ct-allpairs', 'requises - couvertes', 'couvertes - requises'],
    ['ct-classes', 'if valeur < lo:', 'if valeur <= lo:'],
    ['ct-classes', '(lo + hi) // 2', 'lo'],
    ['ct-limites', '{lo, hi, lo - 1, hi + 1}', '{lo, hi}'],
    ['ct-decision', 'ai == aj', 'True'],
  ])('%s refuse « %s » remplacé par « %s »', (id, avant, apres) => {
    const e = ctM(id).ecrire
    expect(e.solution).toContain(avant)
    expect(reussi(e.solution.replace(avant, apres), e)).toBe(false)
  })

  it.each([
    ['ct2-gav', 'len(parties) != 3', 'len(parties) < 3'],
    ['ct2-gav', 'chaine.split(":")', 'chaine.split(":", 2)'],
    ['ct2-pom', 'mots[0] == \"dependency\"', 'True'],
    ['ct2-pom', 'if not mots:', 'if mots:'],
    ['ct2-registre', 'if gav in stockage:', 'if gav not in stockage:'],
    ['ct2-resolveur', 'if gav in resultat:', 'if gav not in resultat:'],
    ['ct2-resolveur', 'a_faire.append(suivant)', 'pass'],
  ])('%s refuse « %s » remplacé par « %s »', (id, avant, apres) => {
    const e = ctM(id).ecrire
    expect(e.solution).toContain(avant)
    expect(reussi(e.solution.replace(avant, apres), e)).toBe(false)
  })

  it.each([
    ['ct3-naviguer', 'if b == b2', 'if b != b2'],
    ['ct3-fermeture', 'resultat = set(R)', 'resultat = set()'],
    ['ct3-resolve', 'atteints = set(directes)', 'atteints = set()'],
    ['ct3-contraintes', 'cloture = set(dep)', 'cloture = set()'],
    ['ct3-contraintes', 'x != y and gn[x] == gn[y]', 'x == y and gn[x] == gn[y]'],
  ])('%s refuse « %s » remplacé par « %s »', (id, avant, apres) => {
    const e = ctM(id).ecrire
    expect(e.solution).toContain(avant)
    expect(reussi(e.solution.replace(avant, apres), e)).toBe(false)
  })

  it.each([
    ['ct4-temporel', 'return all(p(e) for e in trace)', 'return any(p(e) for e in trace)'],
    ['ct4-publier', 'proprio in fuite', 'proprio not in fuite'],
    ['ct4-surete', 'trace[i] <= trace[i + 1]', 'trace[i] >= trace[i + 1]'],
    ['ct4-exposition', 'if d in publies:', 'if d not in publies:'],
    ['ct4-exposition', ') & malicious', ') | malicious'],
  ])('%s refuse « %s » remplacé par « %s »', (id, avant, apres) => {
    const e = ctM(id).ecrire
    expect(e.solution).toContain(avant)
    expect(reussi(e.solution.replace(avant, apres), e)).toBe(false)
  })

  it.each([
    ['demo3-id', 'oid in c["text"]', 'oid not in c["text"]'],
    ['demo3-fraicheur', 'c["status"] == "current"', 'c["status"] != "current"'],
    ['demo3-taux', 'key=lambda kv: -kv[1]', 'key=lambda kv: kv[1]'],
  ])('%s refuse « %s » remplacé par « %s »', (id, avant, apres) => {
    const e = ctM(id).ecrire
    expect(e.solution).toContain(avant)
    expect(reussi(e.solution.replace(avant, apres), e)).toBe(false)
  })
})

describe('scikit-learn dans le navigateur', () => {
  const lancer = (code: string, appel: string, attendu: string) => verifier(code, { jeu: 'ml', solution: '', verif: { tests: [{ nom: 't', appel, attendu }] } })
  it('entraîne un vrai modèle et compare des tableaux numpy ou pandas', () => {
    const r = lancer("from sklearn.linear_model import LinearRegression\nd = charger('logements')\nm = LinearRegression().fit(d[['surface']], d['prix'])", '[m.coef_.shape, d.head(2)]', "[(1,), {'surface': [30, 40], 'prix': [145, 170]}]")
    expect(r.erreur).toBeNull()
    expect(r.tests[0].juste).toBe(true)
  })
  it('accepte un arrondi à 2 décimales, mais pas un autre résultat proche', () => {
    const juste = (obtenu: string, attendu: string) => lancer(`r = ${obtenu}`, 'r', attendu).tests[0].juste
    expect(juste('0.94', '0.9441')).toBe(true)
    expect(juste('0.9441', '0.94')).toBe(true)
    expect(juste('0.9441', '0.9489')).toBe(false)
    expect(juste('0.96', '0.9441')).toBe(false)
    expect(juste('2', '3')).toBe(false)
  })
  it('explique les erreurs fréquentes', () => {
    const conseil = (c: string) => lancer(c, '1', '1').erreur?.conseil
    expect(conseil("from sklearn.linear_model import LinearRegression\nd = charger('logements')\nLinearRegression().fit(d['surface'], d['prix'])")).toContain('deux crochets')
    expect(conseil("from sklearn.linear_model import LinearRegression\nLinearRegression().predict([[1]])")).toContain('fit avant predict')
    expect(conseil('LinearRegression()')).toContain('import')
    expect(conseil('import matplotlib.pyplot as plt')).toContain('notebook')
  })
})
