import { useMemo, useState } from 'react'
import { citer } from '../contenu/index.ts'
import type { QuestionQuiz } from '../contenu/schema.ts'
import { reagir } from '../audio/voix.ts'
import { Ecouter } from './Audio.tsx'
import { Code, Md } from './commun.tsx'
import { melanger } from './Niveaux.tsx'

interface Props {
  q: QuestionQuiz
  /** En examen : une seule réponse, sans correction immédiate. */
  examen?: boolean
  repondu: (juste: boolean) => void
}

export function QuestionVue({ q, examen, repondu }: Props) {
  const [valide, setValide] = useState(false)
  const [rep, setRep] = useState<string[]>([])
  const choix = useMemo(() => ('choix' in q ? melanger(q.choix, q.id) : []), [q])
  const etapes = useMemo(() => (q.type === 'ordre' ? melanger(q.etapes, q.id) : []), [q])
  const ordre = q.type === 'ordre' ? (rep.length ? rep : etapes) : []
  const complet = q.type === 'ordre' || (q.type === 'associer' ? q.paires.every((_, i) => rep[i]) : rep.length > 0)

  const juste =
    q.type === 'ordre' ? ordre.every((x, i) => x === q.etapes[i])
    : q.type === 'associer' ? q.paires.every((p, i) => rep[i] === p.droite)
    : q.choix.every((c) => c.juste === rep.includes(c.texte))
  const montrer = valide && !examen

  const bouger = (i: number, d: number) => {
    const s = [...ordre]
    ;[s[i], s[i + d]] = [s[i + d], s[i]]
    setRep(s)
  }
  return (
    <form className="pile" onSubmit={(e) => { e.preventDefault(); setValide(true); if (!examen) reagir(juste ? 'juste' : 'faux'); repondu(juste) }}>
      {q.titre && !examen && <h2>{q.titre}</h2>}
      <Md>{q.enonce}</Md>
      {q.code && <Code>{q.code}</Code>}
      {!examen && <div><Ecouter texte={valide ? q.aRetenir : 'choix' in q ? `${q.enonce}\n${choix.map((c) => c.texte).join('\n')}` : q.enonce} /></div>}
      {q.type === 'multiple' && <p className="source">Plusieurs réponses possibles.</p>}

      {'choix' in q && (
        <fieldset className="choix" disabled={valide}>
          <legend className="invisible">Réponses</legend>
          {choix.map((c) => {
            const coche = rep.includes(c.texte)
            return (
              <label key={c.texte} className={montrer ? (c.juste ? 'juste' : coche ? 'faux' : '') : ''}>
                <input type={q.type === 'unique' ? 'radio' : 'checkbox'} name={q.id} checked={coche}
                  onChange={() => setRep(q.type === 'unique' ? [c.texte] : coche ? rep.filter((x) => x !== c.texte) : [...rep, c.texte])} />
                <span>{c.texte}{montrer && <small><strong>{c.juste ? 'Vrai. ' : 'Faux. '}</strong>{c.pourquoi}</small>}</span>
              </label>
            )
          })}
        </fieldset>
      )}

      {q.type === 'associer' && (
        <ul className="liste">
          {q.paires.map((p, i) => (
            <li key={p.gauche}><div>
              <label htmlFor={`${q.id}-${i}`}>{p.gauche}</label>
              <span>
                <select id={`${q.id}-${i}`} className="champ" disabled={valide} value={rep[i] ?? ''} onChange={(e) => { const r = [...rep]; r[i] = e.target.value; setRep(r) }}>
                  <option value="" disabled>Choisir</option>
                  {q.options.map((o) => <option key={o}>{o}</option>)}
                </select>
                {montrer && <strong className={rep[i] === p.droite ? 'bon' : 'mauvais'}>{rep[i] === p.droite ? ' Exact' : ` ${p.droite}`}</strong>}
              </span>
            </div></li>
          ))}
        </ul>
      )}

      {q.type === 'ordre' && (
        <ol className="liste">
          {(montrer ? q.etapes : ordre).map((x, i) => (
            <li key={x}><div>
              <span>{i + 1}. {x}</span>
              {!valide && <span>
                <button type="button" className="btn" disabled={i === 0} aria-label={`Monter : ${x}`} onClick={() => bouger(i, -1)}>↑</button>{' '}
                <button type="button" className="btn" disabled={i === ordre.length - 1} aria-label={`Descendre : ${x}`} onClick={() => bouger(i, 1)}>↓</button>
              </span>}
            </div></li>
          ))}
        </ol>
      )}

      {!valide && <div><button type="submit" className="btn fort" disabled={!complet}>Valider</button></div>}
      {montrer && (
        <div className={`verdict ${juste ? 'juste anime-juste' : 'anime-faux'}`} role="status">
          <p><strong>{juste ? 'Juste.' : q.type === 'ordre' ? 'Pas encore. Le bon ordre est affiché.' : 'Pas encore.'}</strong> {q.aRetenir}</p>
          <p className="source">{citer(q.source)}</p>
        </div>
      )}
    </form>
  )
}
