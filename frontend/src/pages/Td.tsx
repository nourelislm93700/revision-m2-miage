import { useState } from 'react'
import { Etiquette, Md } from '../composants/commun.tsx'
import { TablesSql } from '../composants/TablesSql.tsx'
import { ZoneCode } from '../composants/Zone.tsx'
import { citer, tousTd, type AvecMatiere } from '../contenu/index.ts'
import type { Td } from '../contenu/schema.ts'
import { jour } from '../etat/dates.ts'
import { useMagasin } from '../etat/Magasin.tsx'
import { ajouterErreur, resoudreErreur, statut } from '../etat/progression.ts'

export function PageTd({ id, num }: { id: string; num?: string }) {
  const td = tousTd.find((t) => t.id === id)
  if (!td) return <main className="page">Ce TD n’existe pas. <a href="#/">Retour à l’accueil</a></main>
  return num ? <PageQuestion key={num} td={td} num={num} /> : <Plan td={td} />
}

function Plan({ td }: { td: AvecMatiere<Td> }) {
  const { etat } = useMagasin()
  const erreurs = etat.erreurs.filter((e) => !e.resolue && (e.id.startsWith(`${td.id}:`) || td.morceaux.some((m) => e.id.startsWith(`${m.id}:`))))
  return (
    <main className="page" data-matiere={td.matiere} id="contenu">
      <div className="quai">
        <div className="pile" style={{ gap: '2rem' }}>
          <div className="pile serre">
            <p><a href={`#/matiere/${td.matiere}`}>Retour à la matière</a></p>
            <h1>{td.titre}</h1>
            <p>{td.but}</p>
            <p className="source">{citer(td.source)}</p>
          </div>
          <section><h2>À savoir écrire</h2>
            <p>L’essentiel du TD, en {td.morceaux.length} morceaux. Chacun se travaille en 6 niveaux.</p>
            <ul className="liste">
              {td.morceaux.map((m) => <li key={m.id}><a href={`#/atelier/${m.id}/1`}><strong>{m.titre}</strong><span className="statut" data-s={statut(etat, m.id)}>{statut(etat, m.id)}</span></a></li>)}
            </ul>
          </section>
          {td.parties.map((p) => (
            <section key={p.titre}><h2>{p.titre}</h2>
              {p.intro && <Md>{p.intro}</Md>}
              <ul className="liste">
                {p.questions.map((q) => {
                  const r = etat.questions[`${td.id}:${q.num}`]
                  return <li key={q.num}><a href={`#/td/${td.matiere}/${td.id}/${encodeURIComponent(q.num)}`} style={{ flexWrap: 'nowrap' }}><span><strong>{q.num}</strong> {q.enonce.replaceAll('`', '')}</span><span className="statut" data-s={r?.juste ? 'acquis' : ''} style={{ whiteSpace: 'nowrap' }}>{r ? (r.juste ? (q.code ? 'réussie' : 'faite') : 'à revoir') : q.code ? 'code' : 'rédigée'}</span></a></li>
                })}
              </ul>
            </section>
          ))}
        </div>
        <aside className="pile">
          <section className="panneau pile serre"><h2>À revoir avant</h2>
            <ul className="pile serre">{td.revoir.map((r) => <li key={r.texte}>{r.lien ? <a href={r.lien}>{r.texte}</a> : r.texte}</li>)}</ul>
          </section>
          <section className="panneau pile serre"><h2>Exécution</h2><p>{td.execution}</p><p>{td.jeux}</p></section>
          <section className="panneau pile serre"><h2>Bilan de tes erreurs</h2>
            {erreurs.length ? <ul className="pile serre">{erreurs.map((e) => <li key={e.id}><a href={e.lien}>{e.titre}</a><br /><span className="source">{e.detail}</span></li>)}</ul> : <p>Aucune erreur ouverte sur ce TD.</p>}
          </section>
        </aside>
      </div>
    </main>
  )
}

function PageQuestion({ td, num }: { td: AvecMatiere<Td>; num: string }) {
  const { etat, changer } = useMagasin()
  const toutes = td.parties.flatMap((p) => p.questions)
  const i = toutes.findIndex((q) => q.num === num)
  const q = toutes[i]
  const [correction, setCorrection] = useState(false)
  const [essaye, setEssaye] = useState(false)
  if (!q) return <main className="page">Cette question n’existe pas. <a href={`#/td/${td.matiere}/${td.id}`}>Retour au TD</a></main>
  const cle = `${td.id}:${q.num}`
  const lien = (n: string) => `#/td/${td.matiere}/${td.id}/${encodeURIComponent(n)}`
  const noter = (juste: boolean) =>
    changer((e) => {
      const suite = juste ? resoudreErreur(e, cle) : ajouterErreur(e, { id: cle, lien: lien(q.num), titre: `${td.titre}, ${q.num}`, detail: q.enonce })
      return { ...suite, questions: { ...suite.questions, [cle]: { le: jour(), juste } } }
    })
  const reponse = etat.reponses[cle] ?? ''
  const peutVoir = q.code ? essaye : reponse.trim().length >= 10
  const source = q.source ?? { fichier: td.source.fichier, question: q.num }

  const enTete = (
    <div className="pile serre">
      <p><a href={`#/td/${td.matiere}/${td.id}`}>{td.titre}</a></p>
      <div className="rang"><span className="rond">{q.num}</span></div>
      <h1 style={{ fontSize: '1.6rem' }}>{q.enonce.replaceAll('`', '')}</h1>
      {q.code && <Md>{q.code.consigne}</Md>}
      {q.morceau && <p><a href={`#/atelier/${q.morceau}/1`}>Travailler ce code en 6 niveaux</a></p>}
    </div>
  )
  const solution = (
    <div className="pile serre">
      <div>
        <button type="button" className="btn" disabled={!peutVoir} onClick={() => setCorrection(!correction)}>{correction ? 'Cacher la correction' : 'Voir la correction'}</button>
        {!peutVoir && <span className="source"> {q.code ? 'après un premier essai' : 'après avoir écrit ta réponse'}</span>}
      </div>
      {correction && (
        <div className="pile serre">
          {q.code && <pre className="code" tabIndex={0}>{q.code.solution}</pre>}
          {q.reponse && <div className="avis"><Md>{q.reponse}</Md></div>}
          {!q.code && <div className="rang"><strong>Ta réponse disait-elle l’essentiel ?</strong><button type="button" className="btn" onClick={() => noter(true)}>Oui</button><button type="button" className="btn" onClick={() => noter(false)}>Non, à revoir</button></div>}
          <Etiquette texte={td.etiquette} />
        </div>
      )}
    </div>
  )
  const suite = (
    <nav className="rang entre" aria-label="Questions">
      {i > 0 ? <a className="btn" href={lien(toutes[i - 1].num)}>Précédente : {toutes[i - 1].num}</a> : <span />}
      {i < toutes.length - 1 ? <a className="btn" href={lien(toutes[i + 1].num)}>Suivante : {toutes[i + 1].num}</a> : <a className="btn" href={`#/td/${td.matiere}/${td.id}`}>Revenir au TD</a>}
    </nav>
  )
  return (
    <main className="page" data-matiere={td.matiere} id="contenu">
      <div className="cote">
        <div className="pile">
          {enTete}
          {q.code && td.langage === 'sql' && <TablesSql jeu={q.code.jeu} />}
          {q.note && <p className="avis">{q.note}</p>}
          {q.code && solution}
          <p className="source">{citer(source)}</p>
        </div>
        <div className="pile">
          {q.code ? (
            <ZoneCode langage={td.langage} ex={q.code} code={etat.brouillons[cle] ?? q.code.depart} setCode={(c) => changer((e) => ({ ...e, brouillons: { ...e.brouillons, [cle]: c } }))}
              fini={(ok) => { setEssaye(true); if (ok || !etat.questions[cle]?.juste) noter(ok) }} />
          ) : (
            <>
              <label className="pile serre"><strong>Ta réponse</strong>
                <textarea className="champ" style={{ minHeight: '11rem' }} value={reponse} onChange={(e) => { const v = e.target.value; changer((s) => ({ ...s, reponses: { ...s.reponses, [cle]: v } })) }} />
              </label>
              {solution}
            </>
          )}
          {suite}
        </div>
      </div>
    </main>
  )
}
