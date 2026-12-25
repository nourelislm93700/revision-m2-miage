import { matieres } from '../config.ts'
import { tousCours, tousMorceaux, tousQuiz, tousTd } from '../contenu/index.ts'
import { useMagasin } from '../etat/Magasin.tsx'
import { statut } from '../etat/progression.ts'

export function PageMatiere({ id }: { id: string }) {
  const { etat } = useMagasin()
  const m = matieres.find((x) => x.id === id)
  if (!m) return <main className="page">Cette matière n’existe pas. <a href="#/">Retour à l’accueil</a></main>
  const cours = tousCours.filter((c) => c.matiere === id)
  const tds = tousTd.filter((t) => t.matiere === id)
  const quiz = tousQuiz.filter((q) => q.matiere === id)
  const codes = tousMorceaux.filter((x) => x.td.matiere === id)
  const sections = cours.flatMap((c) => c.sections.map((s) => `${c.id}/${s.id}`))
  const questions = tds.flatMap((t) => t.parties.flatMap((p) => p.questions.map((q) => `${t.id}:${q.num}`)))
  const toutBilan: [string, number, number][] = [
    ['Cours lus', sections.filter((s) => etat.sections[s]).length, sections.length],
    ['Questions de TD réussies', questions.filter((q) => etat.questions[q]?.juste).length, questions.length],
    ['Codes acquis', codes.filter((c) => statut(etat, c.morceau.id) === 'acquis').length, codes.length],
  ]
  const bilan = toutBilan.filter(([, , total]) => total > 0)
  return (
    <main className="page" data-matiere={id} id="contenu">
      <div className="quai">
        <div className="pile" style={{ gap: '2rem' }}>
          <h1>{m.nom}</h1>
          {cours.length > 0 && <section><h2>Cours</h2><ul className="liste">
            {cours.map((c) => <li key={c.id}><a href={`#/cours/${id}/${c.id}`}><strong>{c.titre}</strong><span className="statut">{c.sections.filter((s) => etat.sections[`${c.id}/${s.id}`]).length} parties lues sur {c.sections.length}</span></a></li>)}
          </ul></section>}
          {tds.length > 0 && <section><h2>TD</h2><ul className="liste">
            {tds.map((t) => {
              const q = t.parties.flatMap((p) => p.questions)
              return <li key={t.id}><a href={`#/td/${id}/${t.id}`}><strong>{t.titre}</strong><span className="statut">{q.filter((x) => etat.questions[`${t.id}:${x.num}`]?.juste).length} questions réussies sur {q.length}</span></a></li>
            })}
          </ul></section>}
          {codes.length > 0 && <section><h2>Codes à savoir écrire</h2><ul className="liste">
            {codes.map(({ morceau: x, td }) => <li key={x.id}><a href={`#/atelier/${x.id}/1`}><span><strong>{x.titre}</strong> <span className="source">{td.titre}</span></span><span className="statut" data-s={statut(etat, x.id)}>{statut(etat, x.id)}</span></a></li>)}
          </ul></section>}
        </div>
        <aside className="pile">
          <section className="panneau"><h2>Progression</h2>
            <table style={{ width: '100%' }}><tbody>{bilan.map(([n, a, b]) => <tr key={n}><th scope="row" style={{ borderBottomWidth: 1, borderColor: 'var(--trait)', fontWeight: 400 }}>{n}</th><td><strong>{a}</strong> sur {b}</td></tr>)}</tbody></table>
          </section>
          <section className="panneau pile serre"><h2>S’entraîner</h2>
            {quiz.map((q) => <a key={q.id} href={`#/quiz/${q.id}`}>{q.titre}</a>)}
            {tds.length > 0 && <a href={`#/squelettes/${id}`}>Squelettes à connaître</a>}
            <a href="#/examen">Examen blanc</a>
          </section>
        </aside>
      </div>
    </main>
  )
}
