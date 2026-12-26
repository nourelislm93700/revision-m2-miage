import { useRef, useState } from 'react'
import { Code, Md } from '../composants/commun.tsx'
import { matieres, type IdMatiere } from '../config.ts'
import { tousMorceaux, toutesCartes } from '../contenu/index.ts'
import { banqueAssocie, banqueDefi, pointsManche, tirage, tirageAssocie, tirageLigne, type MancheDefi, type MancheLigne, type PaquetAssocie } from '../moteurs/jeux.ts'

const PAR_PARTIE = 10
const PAIRES = 5
type Jeu = 'defi' | 'ligne' | 'associe'
const graine = () => Date.now() >>> 0
const nomMatiere = (m?: IdMatiere) => (m ? matieres.find((x) => x.id === m)?.sigle : 'toutes matières')

/** Écran de choix de matière, commun aux trois jeux. */
function ChoixMatiere({ titre, texte, lancer, retour }: { titre: string; texte: string; lancer: (m?: IdMatiere) => void; retour: () => void }) {
  return (
    <main className="page etroit pile" id="contenu">
      <p className="source"><button type="button" className="lien-sobre" onClick={retour}>← Tous les jeux</button></p>
      <h1>{titre}</h1>
      <p>{texte}</p>
      <p className="source">Choisis une matière, ou joue toutes matières confondues.</p>
      <div className="rang" style={{ flexWrap: 'wrap' }}>
        <button type="button" className="btn fort" onClick={() => lancer(undefined)}>Toutes matières</button>
        {matieres.map((m) => <button type="button" className="btn" key={m.id} onClick={() => lancer(m.id)}>{m.sigle}</button>)}
      </div>
    </main>
  )
}

/** Menu des jeux : porte d'entrée claire vers les trois modes. */
export function PageJeux({ matiere }: { matiere?: string }) {
  const [jeu, setJeu] = useState<Jeu | null>(matiere ? 'defi' : null)
  if (jeu === 'defi') return <JeuDefi matiere={matiere as IdMatiere | undefined} retour={() => setJeu(null)} />
  if (jeu === 'ligne') return <JeuLigne retour={() => setJeu(null)} />
  if (jeu === 'associe') return <JeuAssocie retour={() => setJeu(null)} />
  const jeux: [Jeu, string, string][] = [
    ['defi', 'Défi éclair', 'Dix questions « prédis la sortie » tirées des ateliers, chronométrées. Les bonnes réponses d’affilée font monter une série.'],
    ['ligne', 'Ligne manquante', 'Une ligne de code est cachée : retrouve-la parmi quatre propositions du même langage.'],
    ['associe', 'Associe', 'Relie chaque terme à son explication, le plus vite possible, en un minimum d’essais.'],
  ]
  return (
    <main className="page etroit pile" id="contenu">
      <h1>Jeux</h1>
      <p>Trois façons de réviser en jouant, construites à partir du vrai contenu du site.</p>
      <div className="pile">
        {jeux.map(([id, nom, desc]) => (
          <button type="button" key={id} className="carte-jeu" onClick={() => setJeu(id)}>
            <strong>{nom}</strong>
            <span>{desc}</span>
          </button>
        ))}
      </div>
    </main>
  )
}

/** Défi éclair : sprint de questions « prédis la sortie ». */
function JeuDefi({ matiere, retour }: { matiere?: IdMatiere; retour: () => void }) {
  const [manches, setManches] = useState<MancheDefi[] | null>(null)
  const [choisie, setChoisie] = useState<IdMatiere | undefined>(matiere)
  const [i, setI] = useState(0)
  const [choix, setChoix] = useState<number | null>(null)
  const [score, setScore] = useState(0)
  const [serie, setSerie] = useState(0)
  const [bonnes, setBonnes] = useState(0)
  const depart = useRef(0)

  const lancer = (m?: IdMatiere) => {
    setChoisie(m)
    setManches(tirage(banqueDefi(tousMorceaux, m), PAR_PARTIE, graine()))
    setI(0); setChoix(null); setScore(0); setSerie(0); setBonnes(0)
    depart.current = Date.now()
  }

  if (!manches) return <ChoixMatiere titre="Défi éclair" texte="Dix questions « prédis la sortie » tirées des ateliers, le plus vite et le plus juste possible." lancer={lancer} retour={retour} />

  if (i >= manches.length) return (
    <Fin score={`${score} points`} detail={`${bonnes} bonnes réponses sur ${manches.length} (${nomMatiere(choisie)}). ${bonnes === manches.length ? 'Sans faute, bravo !' : 'Les notions ratées valent une relecture du cours lié.'}`}
      rejouer={() => lancer(choisie)} changer={() => setManches(null)} retour={retour} />
  )

  const m = manches[i]
  const repondu = choix !== null
  const cliquer = (k: number) => {
    if (repondu) return
    const ms = Date.now() - depart.current
    const juste = k === m.bonne
    setChoix(k); setBonnes((b) => b + (juste ? 1 : 0)); setSerie((s) => (juste ? s + 1 : 0))
    setScore((p) => p + pointsManche(juste, ms, juste ? serie : 0))
  }
  const suivant = () => { setI(i + 1); setChoix(null); depart.current = Date.now(); scrollTo(0, 0) }

  return (
    <main className="page etroit pile" data-matiere={m.matiere} id="contenu">
      <p className="source">Défi éclair — question {i + 1} sur {manches.length} · {score} points · série {serie} · {m.titre}</p>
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
        <div className="pile">
          <p><strong>{choix === m.bonne ? 'Exact.' : 'Pas tout à fait.'}</strong></p>
          <Md>{m.pourquoi}</Md>
          <div><button type="button" className="btn fort" onClick={suivant}>{i + 1 < manches.length ? 'Question suivante' : 'Voir le score'}</button></div>
        </div>
      )}
    </main>
  )
}

/** Ligne manquante : retrouver la ligne de code cachée. */
function JeuLigne({ retour }: { retour: () => void }) {
  const [manches, setManches] = useState<MancheLigne[] | null>(null)
  const [choisie, setChoisie] = useState<IdMatiere | undefined>(undefined)
  const [i, setI] = useState(0)
  const [choix, setChoix] = useState<number | null>(null)
  const [score, setScore] = useState(0)
  const [serie, setSerie] = useState(0)
  const [bonnes, setBonnes] = useState(0)
  const depart = useRef(0)

  const lancer = (m?: IdMatiere) => {
    setChoisie(m)
    setManches(tirageLigne(tousMorceaux, m, PAR_PARTIE, graine()))
    setI(0); setChoix(null); setScore(0); setSerie(0); setBonnes(0)
    depart.current = Date.now()
  }

  if (!manches) return <ChoixMatiere titre="Ligne manquante" texte="Une ligne de code est cachée dans la solution. Retrouve-la parmi quatre propositions du même langage." lancer={lancer} retour={retour} />
  if (manches.length === 0) return (
    <main className="page etroit pile" id="contenu">
      <p className="source"><button type="button" className="lien-sobre" onClick={() => setManches(null)}>← Choisir une matière</button></p>
      <h1>Pas encore de manche</h1>
      <p>Cette matière n’a pas assez de code pour ce jeu. Essaie « toutes matières » ou une autre matière.</p>
    </main>
  )

  if (i >= manches.length) return (
    <Fin score={`${score} points`} detail={`${bonnes} lignes retrouvées sur ${manches.length} (${nomMatiere(choisie)}).`}
      rejouer={() => lancer(choisie)} changer={() => setManches(null)} retour={retour} />
  )

  const m = manches[i]
  const repondu = choix !== null
  const cliquer = (k: number) => {
    if (repondu) return
    const ms = Date.now() - depart.current
    const juste = k === m.bonne
    setChoix(k); setBonnes((b) => b + (juste ? 1 : 0)); setSerie((s) => (juste ? s + 1 : 0))
    setScore((p) => p + pointsManche(juste, ms, juste ? serie : 0))
  }
  const suivant = () => { setI(i + 1); setChoix(null); depart.current = Date.now(); scrollTo(0, 0) }

  return (
    <main className="page etroit pile" data-matiere={m.matiere} id="contenu">
      <p className="source">Ligne manquante — {i + 1} sur {manches.length} · {score} points · série {serie} · {m.titre}</p>
      <p>Quelle ligne remplace <code>▮▮▮▮▮▮</code> ?</p>
      <Code>{m.code}</Code>
      <div className="pile">
        {m.choix.map((c, k) => (
          <button type="button" key={k} disabled={repondu} aria-pressed={choix === k}
            className={`btn mono${repondu && k === m.bonne ? ' fort' : ''}`}
            style={repondu && k === choix && k !== m.bonne ? { textDecoration: 'line-through' } : undefined}
            onClick={() => cliquer(k)}>{c}</button>
        ))}
      </div>
      {repondu && (
        <div className="pile">
          <p><strong>{choix === m.bonne ? 'Exact.' : 'Pas tout à fait.'}</strong> La bonne ligne était <code>{m.choix[m.bonne]}</code>.</p>
          <div><button type="button" className="btn fort" onClick={suivant}>{i + 1 < manches.length ? 'Suivant' : 'Voir le score'}</button></div>
        </div>
      )}
    </main>
  )
}

/** Associe : relier chaque terme à son explication. */
function JeuAssocie({ retour }: { retour: () => void }) {
  const [paquet, setPaquet] = useState<PaquetAssocie | null>(null)
  const [choisie, setChoisie] = useState<IdMatiere | undefined>(undefined)
  const [sel, setSel] = useState<string | null>(null)
  const [faits, setFaits] = useState<Set<string>>(new Set())
  const [essais, setEssais] = useState(0)
  const [rate, setRate] = useState<string | null>(null)

  const lancer = (m?: IdMatiere) => {
    const banque = banqueAssocie(toutesCartes as never, m)
    setChoisie(m); setPaquet(tirageAssocie(banque, PAIRES, graine()))
    setSel(null); setFaits(new Set()); setEssais(0); setRate(null)
  }

  if (!paquet) return <ChoixMatiere titre="Associe" texte="Relie chaque terme à son explication, le plus vite possible et en un minimum d’essais." lancer={lancer} retour={retour} />
  if (paquet.gauche.length === 0) return (
    <main className="page etroit pile" id="contenu">
      <p className="source"><button type="button" className="lien-sobre" onClick={() => setPaquet(null)}>← Choisir une matière</button></p>
      <h1>Pas assez de cartes</h1>
      <p>Cette matière n’a pas assez de flashcards pour ce jeu. Essaie « toutes matières » ou une autre matière.</p>
    </main>
  )

  const fini = faits.size === paquet.gauche.length
  if (fini) return (
    <Fin score={`${paquet.gauche.length} paires`} detail={`Trouvées en ${essais} essai${essais > 1 ? 's' : ''} (${nomMatiere(choisie)}). ${essais === paquet.gauche.length ? 'Parfait, aucun faux pas !' : ''}`}
      rejouer={() => lancer(choisie)} changer={() => setPaquet(null)} retour={retour} />
  )

  const clicDroite = (cle: string) => {
    if (sel === null || faits.has(cle)) return
    setEssais((e) => e + 1)
    if (cle === sel) { setFaits((f) => new Set(f).add(cle)); setSel(null); setRate(null) }
    else { setRate(cle); setSel(null) }
  }

  return (
    <main className="page etroit pile" id="contenu">
      <p className="source">Associe — {faits.size} sur {paquet.gauche.length} · {essais} essai{essais > 1 ? 's' : ''} ({nomMatiere(choisie)})</p>
      <p>Clique un terme à gauche, puis son explication à droite.</p>
      <div className="associe">
        <div className="pile">
          {paquet.gauche.map((g) => (
            <button type="button" key={g.cle} disabled={faits.has(g.cle)} aria-pressed={sel === g.cle}
              className={`btn${faits.has(g.cle) ? ' fort' : ''}`} onClick={() => setSel(g.cle)}>{g.texte}</button>
          ))}
        </div>
        <div className="pile">
          {paquet.droite.map((d) => (
            <button type="button" key={d.cle} disabled={faits.has(d.cle)}
              className={`btn${faits.has(d.cle) ? ' fort' : ''}${rate === d.cle ? ' rate' : ''}`}
              onClick={() => clicDroite(d.cle)}>{d.texte}</button>
          ))}
        </div>
      </div>
    </main>
  )
}

/** Écran de fin commun : score, rejouer, changer de matière, retour au menu. */
function Fin({ score, detail, rejouer, changer, retour }: { score: string; detail: string; rejouer: () => void; changer: () => void; retour: () => void }) {
  return (
    <main className="page etroit pile" id="contenu">
      <h1>{score}</h1>
      <p>{detail}</p>
      <div className="rang" style={{ flexWrap: 'wrap' }}>
        <button type="button" className="btn fort" onClick={rejouer}>Rejouer</button>
        <button type="button" className="btn" onClick={changer}>Changer de matière</button>
        <button type="button" className="btn" onClick={retour}>Autres jeux</button>
        <a className="btn" href="#/">Accueil</a>
      </div>
    </main>
  )
}
