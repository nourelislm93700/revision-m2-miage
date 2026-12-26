import { useEffect, useState } from 'react'
import { Accueil } from './pages/Accueil.tsx'
import { PageAtelier } from './pages/Atelier.tsx'
import { PageCarnet } from './pages/Carnet.tsx'
import { PageCours } from './pages/Cours.tsx'
import { PageMatiere } from './pages/Matiere.tsx'
import { PageCartes, PageErreurs, PageExamen, PageQuiz, PageReglages, PageSquelettes, PageUneQuestion } from './pages/Outils.tsx'
import { PageTd } from './pages/Td.tsx'
import { matieres } from './config.ts'
import { tousCours, tousQuiz, tousTd } from './contenu/index.ts'
import { PageJeux } from './pages/Jeux.tsx'
import { clic } from './sonClic.ts'
import { useRoute } from './route.ts'

const disponibles = matieres.filter((m) => [...tousTd, ...tousCours, ...tousQuiz].some((x) => x.matiere === m.id))
const liens: [string, string][] = [
  ['', 'Aujourd’hui'], ...disponibles.map((m): [string, string] => [`matiere/${m.id}`, m.sigle]),
]
const outils: [string, string][] = [
  ['cartes', 'Flashcards'], ['erreurs', 'Erreurs'], ['examen', 'Examen blanc'],
  ['notebook', 'Notebook'], ['squelettes', 'Squelettes'], ['reglages', 'Réglages'],
]

function lireTheme() {
  try {
    return localStorage.getItem('theme') ?? 'auto'
  } catch {
    return 'auto'
  }
}

export function App() {
  const r = useRoute()
  const [theme, setTheme] = useState(lireTheme)
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const appliquer = () => (document.documentElement.dataset.theme = theme === 'sombre' || (theme === 'auto' && mq.matches) ? 'sombre' : 'clair')
    appliquer()
    try {
      localStorage.setItem('theme', theme)
    } catch { /* préférence non gardée */ }
    mq.addEventListener('change', appliquer)
    return () => mq.removeEventListener('change', appliquer)
  }, [theme])
  const chemin = r.join('/')
  useEffect(() => {
    // Les navigateurs récents renvoient une promesse : ne pas la rendre à React.
    void scrollTo(0, 0)
  }, [chemin])
  useEffect(() => {
    // Un bref clic de navigation quand on suit un lien interne (#/…). Pas de voix.
    const surClic = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      if ((e.target as HTMLElement | null)?.closest('a[href^="#/"]')) clic()
    }
    document.addEventListener('click', surClic)
    return () => document.removeEventListener('click', surClic)
  }, [])
  const outilActif = outils.some(([l]) => chemin === l || chemin.startsWith(`${l}/`))

  return (
    <>
      <a className="saut" href="#contenu" onClick={(e) => { e.preventDefault(); const m = document.getElementById('contenu'); m?.setAttribute('tabindex', '-1'); m?.focus() }}>Aller au contenu</a>
      <header className="barre"><div>
        <a className="nom" href="#/">Révision M2 MIAGE</a>
        <nav aria-label="Navigation principale">
          {liens.map(([l, n]) => <a key={l} href={`#/${l}`} aria-current={chemin === l || (l && chemin.startsWith(`${l}/`)) || (['cours', 'td'].includes(r[0]) && l === `matiere/${r[1]}`) ? 'page' : undefined}>{n}</a>)}
          <a href="#/jeu" aria-current={chemin === 'jeu' || chemin.startsWith('jeu/') ? 'page' : undefined}>Jeux</a>
          <details className="nav-outils" open={outilActif}>
            <summary aria-current={outilActif ? 'page' : undefined}>Outils</summary>
            <div className="nav-menu">
              {outils.map(([l, n]) => <a key={l} href={`#/${l}`} aria-current={chemin === l || chemin.startsWith(`${l}/`) ? 'page' : undefined}>{n}</a>)}
            </div>
          </details>
        </nav>
      </div></header>
      {page(r, theme, setTheme)}
    </>
  )
}

function page(r: string[], theme: string, setTheme: (t: string) => void) {
  switch (r[0]) {
    case undefined: return <Accueil />
    case 'matiere': return <PageMatiere id={r[1]} />
    case 'cours': return <PageCours id={r[2]} section={r[3]} />
    case 'td': return <PageTd id={r[2]} num={r[3]} />
    case 'atelier': return <PageAtelier id={r[1]} niveau={Number(r[2])} />
    case 'quiz': return r[2] ? <PageUneQuestion key={r[2]} quiz={r[1]} id={r[2]} /> : <PageQuiz key={r[1] ?? 'jour'} id={r[1]} />
    case 'jeu': return <PageJeux matiere={r[1]} />
    case 'cartes': return <PageCartes />
    case 'erreurs': return <PageErreurs />
    case 'examen': return <PageExamen />
    case 'notebook': return <PageCarnet />
    case 'squelettes': return <PageSquelettes id={r[1]} />
    case 'reglages': return <PageReglages theme={theme} setTheme={setTheme} />
    default: return <main className="page">Cette page n’existe pas. <a href="#/">Retour à l’accueil</a></main>
  }
}
