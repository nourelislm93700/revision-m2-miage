import { useEffect, useState } from 'react'
import { Md } from '../composants/commun.tsx'
import { Editeur } from '../composants/Editeur.tsx'
import { Erreur, Jobs } from '../composants/Resultats.tsx'
import { depuisIpynb, versIpynb, type Cellule } from '../contenu/ipynb.ts'
import { useMagasin } from '../etat/Magasin.tsx'
import { arreterCarnet, executerCellule, reinitialiserCarnet, type ResultatCellule } from '../moteurs/client.ts'

const depart = (): Cellule[] => [
  { id: 'a', type: 'texte', source: '### Word Count\n`sc` est déjà créé. Exécute la cellule, puis change le texte.' },
  { id: 'b', type: 'code', source: 'lignes = sc.parallelize(["bonjour monde bonjour", "monde hadoop", "bonjour hadoop hadoop"], 3)\ncomptes = (lignes.flatMap(lambda l: l.split())\n                 .map(lambda m: (m, 1))\n                 .reduceByKey(lambda a, b: a + b))\ncomptes.collect()' },
  { id: 'c', type: 'code', source: 'print(comptes.toDebugString().decode())' },
  { id: 'd', type: 'code', source: 'ventes = lire_ventes(sc)\nventes.take(3)' },
]

export function PageCarnet() {
  const { etat, changer } = useMagasin()
  const cellules: Cellule[] = etat.brouillons.notebook ? JSON.parse(etat.brouillons.notebook) : depart()
  const [sorties, setSorties] = useState<Record<string, ResultatCellule | { panne: string }>>({})
  const [enCours, setEnCours] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const garder = (c: Cellule[]) => changer((e) => ({ ...e, brouillons: { ...e.brouillons, notebook: JSON.stringify(c) } }))
  const maj = (id: string, source: string) => garder(cellules.map((c) => (c.id === id ? { ...c, source } : c)))
  useEffect(() => () => arreterCarnet(), [])

  const executer = async (c: Cellule) => {
    setEnCours(c.id)
    let ok = true
    try {
      const r = await executerCellule(c.source)
      ok = !r.erreur
      setSorties((s) => ({ ...s, [c.id]: r }))
    } catch (e) {
      ok = false
      setSorties((s) => ({ ...s, [c.id]: { panne: (e as Error).message } }))
    }
    setEnCours(null)
    return ok
  }
  const inserer = (i: number, type: Cellule['type']) => garder([...cellules.slice(0, i), { id: crypto.randomUUID(), type, source: '' }, ...cellules.slice(i)])

  return (
    <main className="page pile" id="contenu" style={{ maxWidth: '64rem', marginInline: 'auto' }}>
      <h1>Notebook Python</h1>
      <p>Python s’exécute dans ton navigateur. <code>sc</code> est une <strong>simulation de Spark</strong> : mêmes opérations RDD, sans cluster. Fonctions disponibles : <code>lire_ventes(sc)</code>, <code>lire_csv(sc, "clients.csv")</code>, <code>mots(ligne)</code>, <code>chemin(nom)</code>.</p>
      <div className="rang">
        <button type="button" className="btn fort" disabled={!!enCours} onClick={async () => { for (const c of cellules) if (c.type === 'code' && c.source.trim() && !(await executer(c))) break }}>Tout exécuter</button>
        <button type="button" className="btn" disabled={!enCours} onClick={arreterCarnet}>Arrêter</button>
        <button type="button" className="btn" disabled={!!enCours} onClick={() => { setSorties({}); void reinitialiserCarnet().then(() => setMessage('Variables et sorties effacées.')).catch((e: Error) => setMessage(e.message)) }}>Réinitialiser</button>
        <button type="button" className="btn" onClick={() => {
          const url = URL.createObjectURL(new Blob([versIpynb(cellules)], { type: 'application/x-ipynb+json' }))
          Object.assign(document.createElement('a'), { href: url, download: 'revision.ipynb' }).click()
          setTimeout(() => URL.revokeObjectURL(url), 1000)
        }}>Exporter .ipynb</button>
        <label className="btn">Importer .ipynb<input type="file" accept=".ipynb" className="invisible" onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          try { const c = depuisIpynb(await f.text()); garder(c); setSorties({}); setMessage(`${f.name} importé : ${c.length} cellules. Les bibliothèques absentes du navigateur ne fonctionneront pas.`) } catch (err) { setMessage((err as Error).message) }
        }} /></label>
      </div>
      {message && <p role="status" className="avis">{message}</p>}
      {cellules.map((c, i) => {
        const s = sorties[c.id]
        return (
          <section key={c.id} className="pile serre" aria-label={`Cellule ${i + 1}`}>
            {c.type === 'code' ? (
              <div>
                <Editeur langage="python" valeur={c.source} changer={(v) => maj(c.id, v)} executer={() => void executer(c)} etiquette={`Cellule ${i + 1}`} />
                <div className="barre-code">
                  <button type="button" className="fort" disabled={!!enCours} onClick={() => void executer(c)}>{enCours === c.id ? 'Exécution…' : 'Exécuter'}</button>
                  <button type="button" onClick={() => garder(cellules.filter((x) => x.id !== c.id))}>Supprimer</button>
                </div>
              </div>
            ) : (
              <div className="panneau pile serre"><Md>{c.source || '*Cellule de texte vide*'}</Md><details><summary>Modifier le texte</summary><textarea className="champ" aria-label={`Texte de la cellule ${i + 1}`} value={c.source} onChange={(e) => maj(c.id, e.target.value)} /><button type="button" className="btn discret" onClick={() => garder(cellules.filter((x) => x.id !== c.id))}>Supprimer</button></details></div>
            )}
            {s && ('panne' in s ? <p className="verdict" role="alert">{s.panne}</p> : <>{s.sortie && <pre className="code" tabIndex={0}>{s.sortie}</pre>}{s.erreur && <Erreur e={s.erreur} />}<Jobs jobs={s.jobs} /></>)}
          </section>
        )
      })}
      <div className="rang"><button type="button" className="btn" onClick={() => inserer(cellules.length, 'code')}>Ajouter du code</button><button type="button" className="btn" onClick={() => inserer(cellules.length, 'texte')}>Ajouter du texte</button></div>
    </main>
  )
}
