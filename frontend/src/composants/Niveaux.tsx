import { useMemo, useState } from 'react'
import type { Morceau } from '../contenu/schema.ts'
import { Code, Md } from './commun.tsx'
import { colorier, colorierLignes } from './couleurs.ts'
import { useVerification, VueResultat } from './Zone.tsx'

type Fini = (sansAide: boolean) => void
const lignesDe = (code: string) => code.trimEnd().split('\n')

/** Mélange stable pour un même texte, toujours différent de l'ordre d'origine. */
export function melanger<T>(xs: T[], graine: string): T[] {
  let h = [...graine].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7)
  const r = xs.map((_, i) => i)
  for (let i = r.length - 1; i > 0; i--) {
    h = (h * 1103515245 + 12345) >>> 0
    const j = Math.floor((h / 2 ** 32) * (i + 1))
    ;[r[i], r[j]] = [r[j], r[i]]
  }
  if (r.length > 1 && r.every((x, i) => x === i)) r.push(r.shift()!)
  return r.map((i) => xs[i])
}

export function Comprendre({ m, fini }: { m: Morceau; fini: Fini }) {
  const [courant, setCourant] = useState(0)
  const [vues, setVues] = useState(new Set([0]))
  const bloc = m.lignes[courant]
  const borne = (l: Morceau['lignes'][number]['l']) => (Array.isArray(l) ? l : [l, l])
  const [debut, fin] = borne(bloc.l)
  const voir = (i: number) => {
    setCourant(i)
    const v = new Set(vues).add(i)
    setVues(v)
    if (v.size === m.lignes.length) fini(true)
  }
  return (
    <div className="cote code-dabord">
      <div className="pile">
        <h3>{debut === fin ? `Ligne ${debut}` : `Lignes ${debut} à ${fin}`}</h3>
        <dl className="explication" aria-live="polite">
          <dt>Ce que ça fait</dt><dd>{bloc.fait}</dd>
          <dt>Pourquoi</dt><dd>{bloc.pourquoi}</dd>
          <dt>Sans cette ligne</dt><dd>{bloc.sans}</dd>
          <dt>Les données ensuite</dt><dd>{bloc.apres}</dd>
        </dl>
        <div className="rang">
          <button type="button" className="btn" disabled={courant === 0} onClick={() => voir(courant - 1)}>Précédent</button>
          <button type="button" className="btn fort" disabled={courant === m.lignes.length - 1} onClick={() => voir(courant + 1)}>Suivant</button>
          <span className="source">{vues.size} passage{vues.size > 1 ? 's' : ''} lu{vues.size > 1 ? 's' : ''} sur {m.lignes.length}</span>
        </div>
      </div>
      <div className="code lecture">
        {colorierLignes(m.ecrire.solution.trimEnd(), m.langage).map((html, i) => {
          const n = m.lignes.findIndex(({ l }) => i + 1 >= borne(l)[0] && i + 1 <= borne(l)[1])
          return <button key={i} type="button" aria-pressed={n === courant} onClick={() => voir(n)} dangerouslySetInnerHTML={{ __html: html || ' ' }} />
        })}
      </div>
    </div>
  )
}

export function Predire({ m, fini, rate }: { m: Morceau; fini: Fini; rate: () => void }) {
  const choix = useMemo(() => melanger(m.predire.choix, m.id), [m])
  const [c, setC] = useState<number | null>(null)
  const [valide, setValide] = useState(false)
  const [essais, setEssais] = useState(0)
  const bon = valide && c !== null && choix[c].juste
  return (
    <div className="cote">
      <div className="pile">
        <h3>{m.predire.question}</h3>
        <form className="pile" onSubmit={(e) => {
          e.preventDefault()
          setValide(true)
          setEssais(essais + 1)
          if (choix[c!].juste) fini(essais === 0)
          else rate()
        }}>
          <fieldset className="choix">
            <legend className="invisible">Ta prédiction</legend>
            {choix.map((x, i) => (
              <label key={x.texte} className={valide && c === i ? (x.juste ? 'juste' : 'faux') : ''}>
                <input type="radio" name="predire" checked={c === i} disabled={bon} onChange={() => { setC(i); setValide(false) }} />
                <span>{x.texte}{valide && c === i && <small>{x.juste ? 'Exact. ' : 'Non. '}{x.pourquoi}</small>}</span>
              </label>
            ))}
          </fieldset>
          <div><button type="submit" className="btn fort" disabled={c === null || valide}>Valider ma prédiction</button></div>
        </form>
      </div>
      <Code langage={m.langage}>{m.predire.code ?? m.ecrire.solution}</Code>
    </div>
  )
}

export function Ordonner({ m, fini, rate }: { m: Morceau; fini: Fini; rate: () => void }) {
  const depart = useMemo(() => melanger(lignesDe(m.ecrire.solution).map((texte, id) => ({ id, texte, html: colorierLignes(m.ecrire.solution.trimEnd(), m.langage)[id] })).filter((x) => x.texte.trim()), m.id), [m])
  const [l, setL] = useState(depart)
  const [essais, setEssais] = useState(0)
  const v = useVerification(m.langage, m.ecrire, (ok) => {
    setEssais((e) => e + 1)
    if (ok) fini(essais === 0)
    else rate()
  })
  const bouger = (i: number, d: number) => {
    const s = [...l]
    ;[s[i], s[i + d]] = [s[i + d], s[i]]
    setL(s)
    v.effacer()
  }
  return (
    <div className="cote">
      <div className="pile">
        <h3>Remets les lignes en ordre</h3>
        <Md>{m.ecrire.consigne}</Md>
        <p className="source">Le code est vraiment exécuté : si un autre ordre fonctionne, il est accepté.</p>
        <VueResultat resultat={v.resultat} enCours={v.enCours} langage={m.langage} />
      </div>
      <div>
        <ol className="ordonner">
          {l.map((x, i) => (
            <li key={x.id}>
              <code dangerouslySetInnerHTML={{ __html: x.html || ' ' }} />
              <button type="button" disabled={i === 0} aria-label={`Monter la ligne ${i + 1}`} onClick={() => bouger(i, -1)}>↑</button>
              <button type="button" disabled={i === l.length - 1} aria-label={`Descendre la ligne ${i + 1}`} onClick={() => bouger(i, 1)}>↓</button>
            </li>
          ))}
        </ol>
        <div className="barre-code"><button type="button" className="fort" disabled={v.enCours} onClick={() => void v.lancer(l.map((x) => x.texte).join('\n'))}>Vérifier l’ordre</button></div>
      </div>
    </div>
  )
}

/** Découpe la solution autour des mots cachés, cherchés de gauche à droite. */
export function decouper(code: string, mots: string[]): { avant: string; mot: string }[] {
  let reste = code.trimEnd()
  const r = mots.map((mot) => {
    const i = reste.indexOf(mot)
    const avant = reste.slice(0, i)
    reste = reste.slice(i + mot.length)
    return { avant, mot }
  })
  return [...r, { avant: reste, mot: '' }]
}

export function Completer({ m, fini, rate }: { m: Morceau; fini: Fini; rate: () => void }) {
  const [passe, setPasse] = useState(0)
  const [aide, setAide] = useState(false)
  return (
    <div className="pile">
      <h3>Passage {passe + 1} sur 3 : {['quelques mots', 'des expressions', 'des morceaux entiers'][passe]}</h3>
      <Md>{m.ecrire.consigne}</Md>
      <Passe key={passe} m={m} passe={passe} rate={() => { setAide(true); rate() }} suite={() => (passe < 2 ? setPasse(passe + 1) : fini(!aide))} />
    </div>
  )
}

function Passe({ m, passe, suite, rate }: { m: Morceau; passe: number; suite: () => void; rate: () => void }) {
  const parts = useMemo(() => decouper(m.ecrire.solution, m.trous[passe]), [m, passe])
  const [r, setR] = useState<string[]>(m.trous[passe].map(() => ''))
  const [bon, setBon] = useState<boolean | null>(null)
  const v = useVerification(m.langage, m.ecrire, (ok) => {
    setBon(ok)
    if (!ok) rate()
  })
  const code = parts.map((p, i) => p.avant + (p.mot ? r[i] : '')).join('')
  return (
    <form className="pile" onSubmit={(e) => { e.preventDefault(); if (bon) suite(); else void v.lancer(code) }}>
      <div className="code trous">
        {parts.map((p, i) => (
          <span key={i}>
            <span dangerouslySetInnerHTML={{ __html: colorier(p.avant, m.langage) }} />
            {p.mot && (
              <input aria-label={`Trou ${i + 1}`} value={r[i]} spellCheck={false} autoCapitalize="off" autoComplete="off" readOnly={!!bon}
                className={bon === null ? '' : bon || r[i].replace(/\s+/g, '').toLowerCase() === p.mot.replace(/\s+/g, '').toLowerCase() ? 'bon' : 'mauvais'}
                style={{ width: `${Math.max(p.mot.length + 2, 6)}ch` }}
                onChange={(e) => { setR(r.map((x, j) => (j === i ? e.target.value : x))); setBon(null) }} />
            )}
          </span>
        ))}
      </div>
      <div className="rang">
        <button type="submit" className="btn fort" disabled={v.enCours || (!bon && r.some((x) => !x.trim()))}>{bon ? (passe < 2 ? 'Passage suivant' : 'Terminer ce niveau') : 'Vérifier'}</button>
        {bon === false && <span>Les trous soulignés en rouge diffèrent de la solution prévue.</span>}
      </div>
      <VueResultat resultat={v.resultat} enCours={v.enCours} langage={m.langage} />
    </form>
  )
}
