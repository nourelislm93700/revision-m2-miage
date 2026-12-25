import { useEffect, useState } from 'react'
import type { Exercice, Langage } from '../contenu/schema.ts'
import type { ResultatSql } from '../moteurs/banc-sql.ts'
import { arreter, prechauffer, verifierCode, verifierSql, type ResultatPython } from '../moteurs/client.ts'
import { Code } from './commun.tsx'
import { Editeur } from './Editeur.tsx'
import { VerdictPython, VerdictSql } from './Resultats.tsx'

type Resultat = { sql: ResultatSql } | { python: ResultatPython } | { panne: string }

const juste = (r: Resultat) => ('sql' in r ? !!r.sql.verdict?.juste : 'python' in r ? !r.python.erreur && r.python.tests.length > 0 && r.python.tests.every((t) => t.juste) : false)

/** Exécute un code et le vérifie. Partagé par tous les niveaux et toutes les questions. */
export function useVerification(langage: Langage, ex: Exercice, fini: (juste: boolean, code: string) => void) {
  const [resultat, setResultat] = useState<Resultat | null>(null)
  const [enCours, setEnCours] = useState(false)
  useEffect(() => {
    setResultat(null)
    prechauffer(langage, ex.jeu)
  }, [langage, ex])

  const lancer = async (code: string) => {
    if (enCours) return false
    setEnCours(true)
    setResultat(null)
    let r: Resultat
    try {
      r = langage === 'sql' ? { sql: await verifierSql(code, ex) } : { python: await verifierCode(langage, code, ex) }
    } catch (e) {
      r = { panne: (e as Error).message }
    }
    setResultat(r)
    setEnCours(false)
    if (!('panne' in r)) fini(juste(r), code)
    return juste(r)
  }
  return { resultat, enCours, lancer, stop: () => arreter(langage), effacer: () => setResultat(null) }
}

export function VueResultat({ resultat, enCours, langage }: { resultat: Resultat | null; enCours: boolean; langage: Langage }) {
  if (enCours) return <p role="status">{langage === 'r' ? 'Exécution… Le premier lancement charge R, cela prend quelques secondes.' : langage === 'python' ? 'Exécution… Le premier lancement charge Python, cela prend quelques secondes (jusqu’à une minute avec scikit-learn).' : 'Exécution…'}</p>
  if (!resultat) return null
  if ('panne' in resultat) return <p className="verdict" role="alert">{resultat.panne}</p>
  return 'sql' in resultat ? <VerdictSql r={resultat.sql} /> : <VerdictPython r={resultat.python} />
}

interface Props {
  langage: Langage
  ex: Exercice
  code: string
  setCode: (c: string) => void
  fini: (juste: boolean, code: string) => void
  /** Active le mode papier : sans coloration ni exécution, comparaison à la fin. */
  papier?: boolean
  outils?: React.ReactNode
}

export function ZoneCode({ langage, ex, code, setCode, fini, papier, outils }: Props) {
  const v = useVerification(langage, ex, fini)
  const [comparer, setComparer] = useState(false)
  useEffect(() => setComparer(false), [ex, papier])
  const vide = !code.trim() || code.trim() === ex.depart.trim()
  return (
    <div className="pile">
      <div>
        {papier ? (
          <textarea className="papier" aria-label="Ta copie" spellCheck={false} autoCapitalize="off" autoCorrect="off" value={code} onChange={(e) => setCode(e.target.value)} readOnly={comparer} />
        ) : (
          <Editeur langage={langage} valeur={code} changer={setCode} executer={() => void v.lancer(code)} etiquette={`Éditeur ${{ sql: 'SQL', python: 'Python', r: 'R', mongo: 'MongoDB' }[langage]}`} />
        )}
        <div className="barre-code">
          {papier ? (
            <button type="button" className="fort" disabled={vide || v.enCours || comparer} onClick={async () => { await v.lancer(code); setComparer(true) }}>J’ai fini : comparer</button>
          ) : (
            <button type="button" className="fort" disabled={vide || v.enCours} onClick={() => void v.lancer(code)}>Exécuter</button>
          )}
          {v.enCours && <button type="button" onClick={v.stop}>Arrêter</button>}
          <button type="button" disabled={code === ex.depart} onClick={() => { setCode(ex.depart); setComparer(false); v.effacer() }}>Recommencer</button>
          {outils}
        </div>
      </div>
      <VueResultat resultat={v.resultat} enCours={v.enCours} langage={langage} />
      {comparer && (
        <div className="pile serre">
          <h3>Une solution possible</h3>
          <Code langage={langage}>{ex.solution}</Code>
          <p>Ton code peut être différent et juste : fie-toi aux tests. Relis surtout la ponctuation et l’ordre des étapes.</p>
        </div>
      )}
    </div>
  )
}
