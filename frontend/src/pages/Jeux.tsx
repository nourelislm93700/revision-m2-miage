import { useEffect, useRef, useState } from 'react'
import { jouer } from '../audio/sons.ts'
import { reagir } from '../audio/voix.ts'
import { ReglagesAudio } from '../composants/Audio.tsx'
import { Code, Md } from '../composants/commun.tsx'
import { matieres, type IdMatiere } from '../config.ts'
import { tousMorceaux } from '../contenu/index.ts'
import { banqueDefi, pointsManche, tirage, type MancheDefi } from '../moteurs/jeux.ts'

const PAR_PARTIE = 10
/** Part de bonnes réponses pour « Mission réussie ». */
const SEUIL = 0.8

/** Défi éclair : un sprint de questions « prédis la sortie » tirées des ateliers, chronométré. */
export function PageJeux({ matiere }: { matiere?: string }) {
  const [choisie, setChoisie] = useState<IdMatiere | undefined>(matiere as IdMatiere | undefined)
  const [manches, setManches] = useState<MancheDefi[] | null>(null)
  const [i, setI] = useState(0)
  const [choix, setChoix] = useState<number | null>(null)
  const [score, setScore] = useState(0)
  const [serie, setSerie] = useState(0)
  const [bonnes, setBonnes] = useState(0)
  const depart = useRef(0)

  // Tic-tac pendant les cinq dernières secondes du bonus de rapidité (20 s).
  const attend = manches !== null && i < manches.length && choix === null
  useEffect(() => {
    if (!attend) return
    const minuteurs = [15, 16, 17, 18, 19].map((s) => setTimeout(() => jouer('tic'), s * 1000))
    return () => minuteurs.forEach(clearTimeout)
  }, [attend, i])

  const lancer = (m?: IdMatiere) => {
    setChoisie(m)
    setManches(tirage(banqueDefi(tousMorceaux, m), PAR_PARTIE, Date.now() >>> 0))
    setI(0); setChoix(null); setScore(0); setSerie(0); setBonnes(0)
    depart.current = Date.now()
  }

  if (!manches) {
    return (
      <main className="page etroit pile" id="contenu">
        <h1>Défi éclair</h1>
        <p>Dix questions « prédis la sortie » tirées des ateliers, le plus vite et le plus juste possible. Les bonnes réponses d’affilée font monter une série, qui rapporte des points bonus.</p>
        <p className="source">Choisis une matière, ou lance un défi toutes matières confondues.</p>
        <div className="rang" style={{ flexWrap: 'wrap' }}>
          <button type="button" className="btn fort" onClick={() => lancer(undefined)}>Toutes matières</button>
          {matieres.map((m) => <button type="button" className="btn" key={m.id} onClick={() => lancer(m.id)}>{m.sigle}</button>)}
        </div>
        <ReglagesAudio />
      </main>
    )
  }

  if (i >= manches.length) {
    const nom = choisie ? matieres.find((m) => m.id === choisie)?.sigle : 'toutes matières'
    return (
      <main className="page etroit pile" id="contenu">
        {bonnes >= manches.length * SEUIL && <p className="mission">Mission réussie</p>}
        <h1>{score} points</h1>
        <p>{bonnes} bonnes réponses sur {manches.length} ({nom}). {bonnes === manches.length ? 'Sans faute, bravo !' : 'Les notions ratées valent une relecture du cours lié.'}</p>
        <div className="rang">
          <button type="button" className="btn fort" onClick={() => lancer(choisie)}>Rejouer</button>
          <button type="button" className="btn" onClick={() => setManches(null)}>Changer de matière</button>
          <a className="btn" href="#/">Accueil</a>
        </div>
      </main>
    )
  }

  const m = manches[i]
  const repondu = choix !== null
  const cliquer = (k: number) => {
    if (repondu) return
    const ms = Date.now() - depart.current
    const juste = k === m.bonne
    setChoix(k)
    reagir(juste ? 'juste' : 'faux', juste ? serie + 1 : 0)
    setBonnes((b) => b + (juste ? 1 : 0))
    setSerie((s) => (juste ? s + 1 : 0))
    setScore((p) => p + pointsManche(juste, ms, juste ? serie : 0))
  }
  const suivant = () => { if (i + 1 === manches.length && bonnes >= manches.length * SEUIL) reagir('mission'); setI(i + 1); setChoix(null); depart.current = Date.now(); scrollTo(0, 0) }

  return (
    <main className="page etroit pile" data-matiere={m.matiere} id="contenu">
      <p className="source">Défi éclair — question {i + 1} sur {manches.length} · {score} points · série {serie} · {m.titre}</p>
      <div className={`chrono${repondu ? ' arret' : ''}`} key={i} aria-hidden="true" />
      <Md>{m.question}</Md>
      {m.code && <Code>{m.code}</Code>}
      <div className="pile">
        {m.choix.map((c, k) => (
          <button type="button" key={k} disabled={repondu} aria-pressed={choix === k}
            className={`btn${repondu && k === m.bonne ? ' fort' : ''}`}
            style={repondu && k === choix && k !== m.bonne ? { textDecoration: 'line-through' } : undefined}
            onClick={() => cliquer(k)}>{c}</button>
        ))}
      </div>
      {repondu && (
        <div className={`pile ${choix === m.bonne ? 'anime-juste' : 'anime-faux'}`}>
          <p><strong>{choix === m.bonne ? 'Exact.' : 'Pas tout à fait.'}</strong></p>
          <Md>{m.pourquoi}</Md>
          <div><button type="button" className="btn fort" onClick={suivant}>{i + 1 < manches.length ? 'Question suivante' : 'Voir le score'}</button></div>
        </div>
      )}
    </main>
  )
}
