import { useState } from 'react'
import { Schema } from '../composants/Schema.tsx'
import { Ecouter } from '../composants/Audio.tsx'
import { Md } from '../composants/commun.tsx'
import { Dag } from '../composants/Dag.tsx'
import { WordCount } from '../composants/WordCount.tsx'
import { tousCours } from '../contenu/index.ts'
import type { Cours } from '../contenu/schema.ts'
import { jour } from '../etat/dates.ts'
import { useMagasin } from '../etat/Magasin.tsx'

export function PageCours({ id, section }: { id: string; section?: string }) {
  const c = tousCours.find((x) => x.id === id)
  const { etat, changer } = useMagasin()
  const i = Math.max(0, c?.sections.findIndex((s) => s.id === section) ?? 0)
  if (!c) return <main className="page">Ce cours n’existe pas. <a href="#/">Retour à l’accueil</a></main>
  const s = c.sections[i]
  const cle = (x: string) => `${c.id}/${x}`
  const base = `#/cours/${c.matiere}/${c.id}`
  const lire = () => changer((e) => ({ ...e, sections: { ...e.sections, [cle(s.id)]: e.sections[cle(s.id)] ?? jour() } }))
  const suivante = c.sections[i + 1]
  return (
    <main className="page" data-matiere={c.matiere} id="contenu">
      <div className="cote" style={{ gridTemplateColumns: undefined }}>
        <nav className="sommaire" aria-label="Parties du cours">
          <p><a href={`#/matiere/${c.matiere}`} style={{ border: 0, padding: 0, color: 'var(--action)' }}>Retour à la matière</a></p>
          <h2 style={{ margin: '0.6rem 0' }}>{c.titre}</h2>
          {c.sections.map((x) => <a key={x.id} href={`${base}/${x.id}`} className={etat.sections[cle(x.id)] ? 'lu' : ''} aria-current={x === s ? 'page' : undefined} style={x === s ? { fontWeight: 800 } : undefined}>{x.titre}{etat.sections[cle(x.id)] && <span className="invisible">, lu</span>}</a>)}
        </nav>
        <article className="pile" style={{ gap: '1.6rem' }}>
          <header><h1>{s.titre}</h1><p className="source">{/\bp\. ?\d/.test(s.pages) ? s.pages : `${c.source.fichier}, pages ${s.pages}`}</p></header>
          <div><Ecouter texte={`${s.titre}\n${s.texte}`} /></div>
          <Md>{s.texte}</Md>
          <Schema matiere={c.matiere} section={s.id} />
          {s.schema === 'wordcount' && <WordCount />}
          {s.schema === 'dag' && <Dag />}
          {s.verifier && <Verifier key={s.id} v={s.verifier} />}
          <div className="rang">
            {suivante ? <a className="btn fort" href={`${base}/${suivante.id}`} onClick={lire}>J’ai compris : {suivante.titre}</a> : <a className="btn fort" href={`#/matiere/${c.matiere}`} onClick={lire}>J’ai compris : fin du cours</a>}
          </div>
        </article>
      </div>
    </main>
  )
}

function Verifier({ v }: { v: NonNullable<Cours['sections'][number]['verifier']> }) {
  const [texte, setTexte] = useState('')
  const [voir, setVoir] = useState(false)
  return (
    <section className="panneau pile">
      <h2>Vérifie que tu as compris</h2>
      <Md>{v.question}</Md>
      <textarea className="champ" aria-label="Ta réponse" value={texte} onChange={(e) => setTexte(e.target.value)} />
      <div><button type="button" className="btn" disabled={texte.trim().length < 5} onClick={() => setVoir(true)}>Comparer</button>{texte.trim().length < 5 && <span className="source"> Écris d’abord ta réponse.</span>}</div>
      {voir && <div className="avis"><Md>{v.reponse}</Md></div>}
    </section>
  )
}
