import { useEffect, useMemo, useRef, useState } from 'react'
import { melanger } from '../composants/Niveaux.tsx'
import { QuestionVue } from '../composants/Question.tsx'
import { Code, Md } from '../composants/commun.tsx'
import { VueResultat, useVerification } from '../composants/Zone.tsx'
import { matieres } from '../config.ts'
import { citer, tousMorceaux, tousQuiz, tousTd, toutesQuestions, type MorceauSitue } from '../contenu/index.ts'
import { enClair, jour } from '../etat/dates.ts'
import { useMagasin } from '../etat/Magasin.tsx'
import { ajouterErreur, etatVide, lireImport, noterCarte, resoudreErreur } from '../etat/progression.ts'
import { clicActif, reglerClic } from '../sonClic.ts'
import { cartesDues } from './Accueil.tsx'

export function PageQuiz({ id }: { id?: string }) {
  const { etat, changer } = useMagasin()
  const quiz = tousQuiz.find((q) => q.id === id)
  // La série est fixée à l'ouverture : elle ne change pas pendant que tu réponds.
  const [serie] = useState(() => {
    if (quiz) return quiz.questions.map((q) => ({ ...q, matiere: quiz.matiere }))
    const rang = (q: { id: string }) => (etat.questions[q.id] ? (etat.questions[q.id].juste ? 2 : 0) : 1)
    return melanger(toutesQuestions, jour()).sort((a, b) => rang(a) - rang(b)).slice(0, 5)
  })
  const [i, setI] = useState(0)
  const [r, setR] = useState<boolean[]>([])
  const q = serie[i]
  if (id && !quiz) return <main className="page">Ce quiz n’existe pas. <a href="#/">Retour à l’accueil</a></main>
  if (!q) {
    const bons = r.filter(Boolean).length
    return (
      <main className="page etroit pile" id="contenu">
        <h1>{bons} bonnes réponses sur {r.length}</h1>
        <p>{bons === r.length ? 'Tout est juste.' : 'Les questions ratées sont dans ton carnet d’erreurs. Elles reviendront en premier.'}</p>
        <div className="rang"><a className="btn fort" href="#/">Revenir à l’accueil</a>{bons < r.length && <a className="btn" href="#/erreurs">Ouvrir le carnet d’erreurs</a>}</div>
      </main>
    )
  }
  return (
    <main className="page etroit pile" data-matiere={q.matiere} id="contenu">
      <p className="source">{quiz?.titre ?? 'Quiz du jour'}, question {i + 1} sur {serie.length}{quiz && `. ${quiz.etiquette}.`}</p>
      <QuestionVue key={q.id} q={q} repondu={(juste) => {
        const s = [...r]
        s[i] = juste
        setR(s)
        changer((e) => {
          const suite = juste ? resoudreErreur(e, q.id) : ajouterErreur(e, { id: q.id, lien: `#/quiz/${tousQuiz.find((z) => z.questions.some((x) => x.id === q.id))!.id}/${q.id}`, titre: q.titre ?? q.enonce, detail: q.aRetenir })
          return { ...suite, questions: { ...suite.questions, [q.id]: { le: jour(), juste } } }
        })
      }} />
      {r[i] !== undefined && <div><button type="button" className="btn fort" onClick={() => { setI(i + 1); scrollTo(0, 0) }}>{i + 1 < serie.length ? 'Question suivante' : 'Voir le résultat'}</button></div>}
    </main>
  )
}

export function PageUneQuestion({ quiz, id }: { quiz: string; id: string }) {
  const { changer } = useMagasin()
  const z = tousQuiz.find((x) => x.id === quiz)
  const q = z?.questions.find((x) => x.id === id)
  if (!q || !z) return <main className="page">Cette question n’existe pas. <a href="#/erreurs">Retour au carnet</a></main>
  return (
    <main className="page etroit pile" data-matiere={z.matiere} id="contenu">
      <p><a href="#/erreurs">Retour au carnet d’erreurs</a></p>
      <QuestionVue q={q} repondu={(juste) => changer((e) => ({ ...(juste ? resoudreErreur(e, q.id) : e), questions: { ...e.questions, [q.id]: { le: jour(), juste } } }))} />
    </main>
  )
}

export function PageCartes() {
  const { etat, changer } = useMagasin()
  const [file, setFile] = useState(() => cartesDues(etat))
  const [vue, setVue] = useState(false)
  const [total] = useState(file.length)
  const c = file[0]
  const noter = (sue: boolean) => {
    changer((e) => noterCarte(e, c.id, sue))
    setFile(sue ? file.slice(1) : [...file.slice(1), c])
    setVue(false)
  }
  if (!c) return <main className="page etroit pile" id="contenu"><h1>Cartes terminées pour aujourd’hui</h1><p>{total ? `${total} cartes revues. ` : ''}Les cartes sues reviennent après 1, 2, 4, 7 puis 14 jours.</p><div><a className="btn fort" href="#/">Revenir à l’accueil</a></div></main>
  return (
    <main className="page etroit pile" data-matiere={c.matiere} id="contenu">
      <h1>Flashcards</h1>
      <p className="source">Encore {file.length} carte{file.length > 1 ? 's' : ''}</p>
      <div className="carte-memo" aria-live="polite"><p><strong>{c.recto}</strong></p>{vue && <><p>{c.verso}</p><p className="source">{citer(c.source)}</p></>}</div>
      {vue ? (
        <div className="rang"><button type="button" className="btn" onClick={() => noter(false)}>À revoir</button><button type="button" className="btn fort" onClick={() => noter(true)}>Je savais</button></div>
      ) : (
        <div><button type="button" className="btn fort" onClick={() => setVue(true)}>Voir la réponse</button></div>
      )}
    </main>
  )
}

export function PageErreurs() {
  const { etat } = useMagasin()
  const ouvertes = etat.erreurs.filter((e) => !e.resolue)
  const resolues = etat.erreurs.filter((e) => e.resolue)
  return (
    <main className="page etroit pile" id="contenu">
      <h1>Carnet d’erreurs</h1>
      {ouvertes.length === 0 && <p>Aucune erreur ouverte. Chaque réponse fausse arrive ici, puis disparaît quand tu la réussis.</p>}
      <ul className="liste">{ouvertes.map((e) => <li key={e.id}><a href={e.lien}><span><strong>{e.titre}</strong><br /><span className="source">{e.detail}</span></span><span className="statut">{enClair(e.le)}</span></a></li>)}</ul>
      {resolues.length > 0 && <details><summary>{resolues.length} erreur{resolues.length > 1 ? 's' : ''} corrigée{resolues.length > 1 ? 's' : ''}</summary><ul className="liste">{resolues.map((e) => <li key={e.id}><a href={e.lien}>{e.titre}</a></li>)}</ul></details>}
    </main>
  )
}

export function PageSquelettes({ id }: { id?: string }) {
  const tds = tousTd.filter((t) => (!id || t.matiere === id) && t.squelettes.length)
  return (
    <main className="page etroit pile" id="contenu">
      <h1>Squelettes à connaître</h1>
      <p>La forme générale de chaque code. Recopie-les de mémoire, puis compare.</p>
      {tds.map((t) => <section key={t.id} className="pile" data-matiere={t.matiere}><h2>{t.titre}</h2>{t.squelettes.map((s) => <div key={s.titre} className="pile serre"><h3>{s.titre}</h3><Code langage={t.langage}>{s.code}</Code></div>)}</section>)}
    </main>
  )
}

export function PageExamen() {
  const { etat, changer } = useMagasin()
  const dispo = matieres.filter((m) => toutesQuestions.some((q) => q.matiere === m.id))
  const [matiere, setMatiere] = useState<string>(() => tousMorceaux[0]?.td.matiere ?? dispo[0].id)
  const max = toutesQuestions.filter((q) => q.matiere === matiere).length
  const [nb, setNb] = useState(15)
  const [codes, setCodes] = useState(1)
  const [minutes, setMinutes] = useState(45)
  const [epreuve, setEpreuve] = useState<{ questions: typeof toutesQuestions; codes: MorceauSitue[]; debut: number } | null>(null)
  if (epreuve) return <Epreuve {...epreuve} minutes={minutes} quitter={() => setEpreuve(null)} enregistrer={(note, sur) => changer((e) => ({ ...e, examens: [{ le: jour(), note, sur, minutes }, ...e.examens].slice(0, 50) }))} />
  const maxCodes = Math.min(4, tousMorceaux.filter((m) => m.td.matiere === matiere).length)
  return (
    <main className="page etroit pile" id="contenu">
      <h1>Examen blanc</h1>
      <p>Format réglable. Ce n’est pas une annale : les questions viennent des quiz du site, et le code s’écrit en mode papier.</p>
      <form className="panneau pile" onSubmit={(e) => {
        e.preventDefault()
        const g = String(Date.now())
        setEpreuve({ questions: melanger(toutesQuestions.filter((q) => q.matiere === matiere), g).slice(0, nb), codes: melanger(tousMorceaux.filter((m) => m.td.matiere === matiere), g).slice(0, codes), debut: Date.now() })
      }}>
        <label>Matière<br /><select className="champ" value={matiere} onChange={(e) => {
          const id = e.target.value
          setMatiere(id)
          setNb(Math.min(nb, toutesQuestions.filter((q) => q.matiere === id).length))
          setCodes(tousMorceaux.some((m) => m.td.matiere === id) ? 1 : 0)
        }}>{dispo.map((m) => <option key={m.id} value={m.id}>{m.nom}</option>)}</select></label>
        <label>Questions (de 1 à {max})<br /><input className="champ" style={{ width: '7rem' }} type="number" min={1} max={max} required value={nb} onChange={(e) => setNb(+e.target.value)} /></label>
        <label>Codes à écrire (de 0 à {maxCodes})<br /><input className="champ" style={{ width: '7rem' }} type="number" min={0} max={maxCodes} required value={codes} onChange={(e) => setCodes(+e.target.value)} /></label>
        <label>Durée en minutes<br /><input className="champ" style={{ width: '7rem' }} type="number" min={1} max={240} required value={minutes} onChange={(e) => setMinutes(+e.target.value)} /></label>
        <div><button type="submit" className="btn fort">Commencer</button></div>
      </form>
      {etat.examens.length > 0 && <section><h2>Tes derniers essais</h2><ul className="liste">{etat.examens.slice(0, 10).map((x, i) => <li key={i}><div><span>{enClair(x.le)}</span><strong>{x.note} sur {x.sur}</strong></div></li>)}</ul></section>}
    </main>
  )
}

function Epreuve({ questions, codes, debut, minutes, quitter, enregistrer }: { questions: typeof toutesQuestions; codes: MorceauSitue[]; debut: number; minutes: number; quitter: () => void; enregistrer: (note: number, sur: number) => void }) {
  const [r, setR] = useState<Record<string, boolean>>({})
  const [copies, setCopies] = useState<Record<string, string>>({})
  const [fini, setFini] = useState(false)
  const [reste, setReste] = useState(minutes * 60)
  const titre = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (fini) return
    const t = setInterval(() => {
      const s = Math.max(0, Math.round((debut + minutes * 60_000 - Date.now()) / 1000))
      setReste(s)
      if (s === 0) setFini(true)
    }, 500)
    return () => clearInterval(t)
  }, [fini, debut, minutes])
  useEffect(() => { if (fini) { scrollTo(0, 0); titre.current?.focus() } }, [fini])
  const notes = useRef(false)
  const bonnes = questions.filter((q) => r[q.id]).length
  const codesOk = codes.filter((c) => r[c.morceau.id]).length
  const note = bonnes + codesOk * 3
  const sur = questions.length + codes.length * 3
  const corriges = codes.every((c) => c.morceau.id in r)
  useEffect(() => {
    if (fini && corriges && !notes.current) { notes.current = true; enregistrer(note, sur) }
  }, [fini, corriges, note, sur, enregistrer])
  return (
    <main className="page etroit pile" style={{ gap: '2.4rem' }} id="contenu">
      <div className="rang entre">
        <h1 ref={titre} tabIndex={-1}>{fini ? (corriges ? `Résultat : ${note} sur ${sur}` : 'Correction en cours') : 'Examen blanc'}</h1>
        {!fini && <span className="rond" role="timer">{Math.floor(reste / 60)} min {String(reste % 60).padStart(2, '0')}</span>}
      </div>
      {fini && <p>{bonnes} questions justes sur {questions.length}. {codes.length > 0 && `${codesOk} codes réussis sur ${codes.length}, 3 points chacun.`}</p>}
      {questions.map((q, i) => (
        <section key={q.id} className="pile">
          <h2>Question {i + 1}</h2>
          {fini ? <><p>{q.enonce}</p><p className={`verdict ${r[q.id] ? 'juste' : ''}`}><strong>{r[q.id] ? 'Juste. ' : q.id in r ? 'Faux. ' : 'Sans réponse. '}</strong>{q.aRetenir}</p></> : <><QuestionVue q={q} examen repondu={(ok) => setR((x) => ({ ...x, [q.id]: ok }))} />{q.id in r && <p className="source">Réponse enregistrée.</p>}</>}
        </section>
      ))}
      {codes.map((c, i) => (
        <section key={c.morceau.id} className="pile">
          <h2>Code {i + 1} : {c.morceau.titre}</h2>
          <Md>{c.morceau.ecrire.consigne}</Md>
          {fini ? <CodeCorrige s={c} code={copies[c.morceau.id] ?? ''} note={(ok) => setR((x) => (c.morceau.id in x ? x : { ...x, [c.morceau.id]: ok }))} /> : <textarea className="papier" spellCheck={false} aria-label={`Copie du code ${i + 1}`} value={copies[c.morceau.id] ?? c.morceau.ecrire.depart} onChange={(e) => setCopies({ ...copies, [c.morceau.id]: e.target.value })} />}
        </section>
      ))}
      <div>{fini ? <button type="button" className="btn fort" onClick={quitter}>Terminer</button> : <button type="button" className="btn fort" onClick={() => setFini(true)}>Rendre la copie</button>}</div>
    </main>
  )
}

function CodeCorrige({ s: { morceau: m }, code, note }: { s: MorceauSitue; code: string; note: (ok: boolean) => void }) {
  const v = useVerification(m.langage, m.ecrire, note)
  const lance = useRef(false)
  useEffect(() => {
    if (lance.current) return
    lance.current = true
    if (code.trim()) void v.lancer(code)
    else note(false)
  })
  return <><Code langage={m.langage}>{code || 'Copie vide'}</Code><VueResultat resultat={v.resultat} enCours={v.enCours} langage={m.langage} /><details><summary>Une solution possible</summary><Code langage={m.langage}>{m.ecrire.solution}</Code></details></>
}

export function PageReglages({ theme, setTheme }: { theme: string; setTheme: (t: string) => void }) {
  const { etat, changer, sauvegarde } = useMagasin()
  const [message, setMessage] = useState('')
  const [effacer, setEffacer] = useState(false)
  const [son, setSon] = useState(clicActif)
  const lien = useMemo(() => URL.createObjectURL(new Blob([JSON.stringify(etat, null, 1)], { type: 'application/json' })), [etat])
  useEffect(() => () => URL.revokeObjectURL(lien), [lien])
  const texte = {
    navigateur: 'Ta progression est enregistrée dans ce navigateur. Exporte-la avant de changer d’ordinateur ou de vider le cache.',
    'navigateur et API': 'Ta progression est enregistrée dans ce navigateur et par l’API du projet.',
    impossible: 'Ce navigateur refuse l’enregistrement (navigation privée ?). Exporte ta progression avant de fermer la page.',
    dépassée: 'Un autre onglet a enregistré une progression plus récente. Recharge cette page.',
  }[sauvegarde]
  return (
    <main className="page etroit pile" style={{ gap: '2rem' }} id="contenu">
      <h1>Réglages</h1>
      <fieldset className="rang"><legend><h2>Affichage</h2></legend>{[['auto', 'Comme l’appareil'], ['clair', 'Clair'], ['sombre', 'Sombre']].map(([v, n]) => <label key={v}><input type="radio" name="theme" checked={theme === v} onChange={() => setTheme(v)} /> {n}</label>)}</fieldset>
      <fieldset className="rang"><legend><h2>Son</h2></legend><label><input type="checkbox" checked={son} onChange={(e) => { setSon(e.target.checked); reglerClic(e.target.checked) }} /> Clic de navigation</label></fieldset>
      <section className="pile serre"><h2>Progression</h2><p>{texte}</p>
        <div className="rang"><a className="btn" href={lien} download={`progression-m2-miage-${jour()}.json`}>Exporter</a>
          <label className="btn">Importer<input type="file" accept="application/json,.json" className="invisible" onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f) return
            try { const n = lireImport(await f.text()); changer(() => n); setMessage('Progression importée.') } catch (err) { setMessage((err as Error).message) }
          }} /></label></div>
        {message && <p role="status" className="avis">{message}</p>}
      </section>
      <section className="pile serre"><h2>Tout effacer</h2>
        {effacer ? <div className="rang"><strong>Effacer toute la progression ? Il n’y a pas de retour en arrière.</strong><button type="button" className="btn fort" onClick={() => { changer(etatVide); setEffacer(false); setMessage('Progression effacée.') }}>Effacer</button><button type="button" className="btn" onClick={() => setEffacer(false)}>Annuler</button></div> : <div><button type="button" className="btn" onClick={() => setEffacer(true)}>Effacer la progression</button></div>}
      </section>
    </main>
  )
}

