import type { ResultatSql } from '../moteurs/banc-sql.ts'
import type { ErreurPython, Job, ResultatPython } from '../moteurs/client.ts'

export function TableauSql({ t }: { t: NonNullable<ResultatSql['tableau']> }) {
  if (!t.colonnes.length) return <p>Commande exécutée. Elle ne renvoie pas de tableau.</p>
  return (
    <>
      <p className="source">
        {t.total.toLocaleString('fr-FR')} ligne{t.total > 1 ? 's' : ''}
        {t.total > t.lignes.length && `, les ${t.lignes.length} premières sont affichées`}
      </p>
      <div className="defile" tabIndex={0} role="region" aria-label="Résultat de la requête" style={{ maxHeight: '22rem' }}>
        <table>
          <thead><tr>{t.colonnes.map((c, i) => <th key={i} scope="col">{c}</th>)}</tr></thead>
          <tbody>
            {t.lignes.map((l, i) => (
              <tr key={i}>{l.map((v, j) => <td key={j}>{v === null ? <em>NULL</em> : typeof v === 'number' ? String(v).replace('.', ',') : v}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

export function Erreur({ e }: { e: ErreurPython }) {
  return (
    <div className="verdict" role="alert">
      <p><strong>{e.ligne ? `Ligne ${e.ligne} : ` : ''}{e.type}</strong></p>
      <p><code>{e.message}</code></p>
      {e.conseil && <p>{e.conseil}</p>}
    </div>
  )
}

export function Jobs({ jobs }: { jobs: Job[] }) {
  if (!jobs.length) return null
  return (
    <details>
      <summary>{jobs.length} job{jobs.length > 1 ? 's' : ''} dans la simulation</summary>
      <div className="defile">
        <table>
          <thead><tr><th>Action</th><th>Stages</th><th>Tâches</th></tr></thead>
          <tbody>{jobs.slice(0, 40).map((j, i) => <tr key={i}><td>{j.action}</td><td>{j.stages}</td><td>{j.taches}</td></tr>)}</tbody>
        </table>
      </div>
    </details>
  )
}

export function VerdictSql({ r }: { r: ResultatSql }) {
  return (
    <div className="pile serre" aria-live="polite">
      {r.erreur && <p className="verdict">{r.erreur}</p>}
      {r.verdict && <p className={`verdict ${r.verdict.juste ? 'juste' : ''}`}><strong>{r.verdict.juste ? 'Réussi. ' : 'Pas encore. '}</strong>{r.verdict.message}</p>}
      {r.tableau && <TableauSql t={r.tableau} />}
    </div>
  )
}

export function VerdictPython({ r }: { r: ResultatPython }) {
  const bons = r.tests.filter((t) => t.juste).length
  return (
    <div className="pile serre" aria-live="polite">
      {r.erreur && <Erreur e={r.erreur} />}
      {r.tests.length > 0 && (
        <>
          <p className={`verdict ${bons === r.tests.length ? 'juste' : ''}`}><strong>Tests réussis : {bons} sur {r.tests.length}</strong></p>
          <ul className="tests">
            {r.tests.map((t) => (
              <li key={t.nom}>
                <span className={t.juste ? 'bon' : 'mauvais'}>{t.juste ? 'Réussi' : 'Échec'}</span> {t.nom}
                {!t.juste && !t.erreur && <div>Obtenu : <code>{t.obtenu}</code><br />Attendu : <code>{t.attendu}</code>{t.indice && <p>{t.indice}</p>}</div>}
                {t.erreur && <Erreur e={t.erreur} />}
              </li>
            ))}
          </ul>
        </>
      )}
      {r.sortie && <pre className="code" tabIndex={0}>{r.sortie}</pre>}
      <Jobs jobs={r.jobs} />
    </div>
  )
}
