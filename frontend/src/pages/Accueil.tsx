import { finPhase1, matieres, phase1, seance } from '../config.ts'
import { toutesCartes, toutesQuestions, toutesSections, tousMorceaux } from '../contenu/index.ts'
import { enClair, jour, joursAvant } from '../etat/dates.ts'
import { useMagasin } from '../etat/Magasin.tsx'
import type { Etat } from '../etat/progression.ts'
import { statut } from '../etat/progression.ts'

/** Prochain niveau utile pour un morceau, ou null s'il n'y a rien à faire aujourd'hui. */
export function prochainNiveau(etat: Etat, id: string, le = jour()): number | null {
  const n = etat.niveaux[id] ?? {}
  if (statut(etat, id) === 'acquis') return null
  if (n[5]?.sansAide) return n[5].le === le ? null : 6
  return [1, 2, 3, 4].find((k) => !n[k]) ?? 5
}

export function cartesDues(etat: Etat, le = jour()) {
  const vues = toutesCartes.filter((c) => etat.cartes[c.id] && etat.cartes[c.id].du <= le)
  const neuves = toutesCartes.filter((c) => !etat.cartes[c.id]).slice(0, 12)
  return [...vues, ...neuves]
}

export function Accueil() {
  const { etat } = useMagasin()
  const le = jour()
  const enPhase1 = le <= finPhase1
  const actives = matieres.filter((m) => m.examen && joursAvant(m.examen) >= 0 && phase1.includes(m.id) === enPhase1).map((m) => m.id)
  const dans = <T,>(xs: T[], id: (x: T) => string) => xs.filter((x) => (actives as string[]).includes(id(x)))

  const dues = dans(cartesDues(etat), (c) => c.matiere)
  const section = dans(toutesSections, (s) => s.cours.matiere).find((s) => !etat.sections[s.cle])
  const luAujourdhui = Object.values(etat.sections).includes(le)
  const codes = dans(tousMorceaux, (m) => m.td.matiere)
    .map((m) => ({ ...m, niveau: prochainNiveau(etat, m.morceau.id) }))
    .filter((m) => m.niveau !== null)
    .sort((a, b) => Number(b.niveau === 6) - Number(a.niveau === 6) || Number(!!etat.niveaux[b.morceau.id]) - Number(!!etat.niveaux[a.morceau.id]))
  const code = codes[0]
  const ecritAujourdhui = Object.values(etat.niveaux).some((n) => n[5]?.le === le || n[6]?.le === le)
  const repondues = dans(toutesQuestions, (q) => q.matiere).filter((q) => etat.questions[q.id]?.le === le).length
  const aQuiz = dans(toutesQuestions, (q) => q.matiere).length > 0
  const total = seance.rappel + seance.notion + seance.code + seance.quiz

  return (
    <main className="page" id="contenu">
      <div className="quai">
        <section className="pile" data-matiere={code?.td.matiere ?? section?.cours.matiere}>
          <h1>Aujourd’hui, {enClair(le)}</h1>
          <p>Une séance complète prend environ {Math.floor(total / 60)} h {total % 60}. Chaque arrêt peut se faire seul.</p>
          <ol className="etapes">
            <li className={dues.length ? '' : 'fait'}>
              <h2>Rappel, {seance.rappel} min</h2>
              {dues.length ? <p><a href="#/cartes">{dues.length} carte{dues.length > 1 ? 's' : ''} à revoir</a></p> : <p>Aucune carte à revoir aujourd’hui.</p>}
            </li>
            <li className={luAujourdhui ? 'fait' : ''}>
              <h2>Une notion, {seance.notion} min</h2>
              {section ? <p><a href={`#/cours/${section.cours.matiere}/${section.cle}`}>{section.section.titre}</a> <span className="source">{section.cours.titre}</span></p> : <p>Tous les cours disponibles sont lus.</p>}
            </li>
            <li className={ecritAujourdhui ? 'fait' : ''}>
              <h2>Un code à écrire, {seance.code} min</h2>
              {code ? <p><a href={`#/atelier/${code.morceau.id}/${code.niveau}`}>{code.morceau.titre}</a> <span className="source">{code.td.titre}, niveau {code.niveau}</span></p> : <p>Rien de plus aujourd’hui : les codes écrits se refont demain.</p>}
            </li>
            <li className={repondues >= 5 ? 'fait' : ''}>
              <h2>Quiz, {seance.quiz} min</h2>
              {aQuiz ? <p><a href="#/quiz">5 questions</a> <span className="source">{repondues} répondue{repondues > 1 ? 's' : ''} aujourd’hui</span></p> : <p>Le quiz de ces matières arrive avec leur contenu.</p>}
            </li>
          </ol>
        </section>
        <section className="departs" aria-label="Examens à venir">
          <h2>Prochains examens</h2>
          <ul>
            {matieres.filter((m) => !m.examen || joursAvant(m.examen) >= 0).map((m) => {
              const j = m.examen ? joursAvant(m.examen) : null
              const pret = tousMorceaux.some((x) => x.td.matiere === m.id) || toutesSections.some((x) => x.cours.matiere === m.id) || toutesQuestions.some((x) => x.matiere === m.id)
              return (
                <li key={m.id} data-matiere={m.id}>
                  <span className="sigle">{m.sigle}</span>
                  <span>{pret ? <a href={`#/matiere/${m.id}`} style={{ color: 'inherit' }}>{m.nom}</a> : m.nom}<small>{m.examen ? `${enClair(m.examen)}, ${m.moment}` : 'Date à confirmer'}{!pret && `. Contenu prévu en ${m.version}`}</small></span>
                  <b>{j === null ? '' : j === 0 ? 'Jour J' : `${j} j`}</b>
                </li>
              )
            })}
          </ul>
        </section>
      </div>
    </main>
  )
}
