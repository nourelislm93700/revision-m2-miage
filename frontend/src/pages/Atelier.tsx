import { useState } from 'react'
import { reagir } from '../audio/voix.ts'
import { Code, Etiquette, Md, Reseau, type Station } from '../composants/commun.tsx'
import { Completer, Comprendre, Ordonner, Predire } from '../composants/Niveaux.tsx'
import { TablesSql } from '../composants/TablesSql.tsx'
import { ZoneCode } from '../composants/Zone.tsx'
import { citer, tousMorceaux, type MorceauSitue } from '../contenu/index.ts'
import { ajouterJours, enClair, jour } from '../etat/dates.ts'
import { useMagasin } from '../etat/Magasin.tsx'
import { ajouterErreur, noterNiveau, resoudreErreur, statut } from '../etat/progression.ts'
import { aller } from '../route.ts'

export const niveaux = ['Comprendre', 'Prédire', 'Ordonner', 'Compléter', 'Écrire', 'Refaire']

export function PageAtelier({ id, niveau }: { id: string; niveau: number }) {
  const s = tousMorceaux.find((x) => x.morceau.id === id)
  const { etat, changer } = useMagasin()
  if (!s) return <main className="page">Cet atelier n’existe pas. <a href="#/">Retour à l’accueil</a></main>
  const { morceau: m, td } = s
  const n = Math.min(6, Math.max(1, niveau || 1))
  const stations = niveaux.map((nom, i): Station => {
    const r = etat.niveaux[m.id]?.[i + 1]
    return { nom, etat: !r ? 'libre' : r.sansAide ? 'fait' : 'aide' }
  })
  const lien = (k: number) => `/atelier/${m.id}/${k}`
  const fini = (sansAide: boolean) => changer((e) => noterNiveau(resoudreErreur(e, `${m.id}:${n}`), m.id, n, sansAide))
  const rate = () =>
    changer((e) => ajouterErreur(e, { id: `${m.id}:${n}`, lien: `#${lien(n)}`, titre: m.titre, detail: `Niveau ${n}, ${niveaux[n - 1]}` }))
  const fait = etat.niveaux[m.id]?.[n]
  // Le niveau 1 est une lecture : pas de réaction. Les niveaux 5 et 6 réagissent dans Ecrire.
  const props = {
    m,
    fini: (sansAide: boolean) => { if (n > 1) reagir('juste'); fini(sansAide) },
    rate: () => { reagir('faux'); rate() },
  }
  return (
    <main data-matiere={td.matiere} id="contenu">
      <div className="bandeau">
        <p><a href={`#/td/${td.matiere}/${td.id}`}>{td.titre}</a></p>
        <h1>{m.titre}</h1>
        <Reseau stations={stations} courant={n - 1} choisir={(i) => aller(lien(i + 1))} />
      </div>
      <div className="page pile" key={`${m.id}-${n}`}>
        {n === 1 && <Comprendre {...props} />}
        {n === 2 && <Predire {...props} />}
        {n === 3 && <Ordonner {...props} />}
        {n === 4 && <Completer {...props} />}
        {n >= 5 && <Ecrire s={s} n={n as 5 | 6} rate={rate} />}
        {fait && n < 6 && (
          <div className="avis rang entre">
            <span><strong>Niveau {n} réussi{fait.sansAide ? '' : ' avec aide'}.</strong> {n === 5 && (statut(etat, m.id) === 'acquis' ? 'Ce code est acquis.' : `Refais-le un autre jour, au niveau 6, pour qu’il soit acquis.`)}</span>
            <a className="btn fort" href={`#${lien(n + 1)}`}>Niveau suivant : {niveaux[n]}</a>
          </div>
        )}
      </div>
    </main>
  )
}

function Ecrire({ s: { morceau: m, td }, n, rate }: { s: MorceauSitue; n: 5 | 6; rate: () => void }) {
  const { etat, changer } = useMagasin()
  const ex = n === 5 ? m.ecrire : m.refaire
  const aujourdhui = jour()
  // Page blanche chaque jour : on ne réussit pas en relisant le code de la veille.
  const cle = `${m.id}:${n}:${aujourdhui}`
  const code = etat.brouillons[cle] ?? ex.depart
  const cleAide = `${m.id}:${n}`
  const aide = etat.aides[cleAide] === aujourdhui
  const [indices, setIndices] = useState(0)
  const [papier, setPapier] = useState(false)
  const [correction, setCorrection] = useState(false)
  const [essaye, setEssaye] = useState(false)
  const [piege, setPiege] = useState<string | null>(null)
  const noterAide = () => changer((e) => ({ ...e, aides: { ...e.aides, [cleAide]: aujourdhui } }))
  const r5 = etat.niveaux[m.id]?.[5]
  const r = etat.niveaux[m.id]?.[n]

  const fini = (ok: boolean, texte: string) => {
    setEssaye(true)
    setPiege(ok || n === 6 ? null : (m.pieges.find((p) => new RegExp(p.si, 'i').test(texte))?.alors ?? null))
    // « Mission réussie » seulement quand le code devient acquis.
    const acquis = ok && statut(etat, m.id) !== 'acquis' && statut(noterNiveau(etat, m.id, n, !aide), m.id) === 'acquis'
    reagir(acquis ? 'mission' : ok ? 'juste' : 'faux')
    if (ok) changer((e) => noterNiveau(resoudreErreur(e, `${m.id}:${n}`), m.id, n, !aide))
    else rate()
  }
  return (
    <div className="cote">
      <div className="pile">
        <Md>{ex.consigne}</Md>
        {m.langage === 'sql' && ex.jeu !== 'vide' && <TablesSql jeu={ex.jeu} />}
        {n === 6 && r5?.le === aujourdhui && (
          <p className="avis">Tu as écrit ce code aujourd’hui. Entraîne-toi si tu veux, mais il sera « acquis » seulement si tu réussis à partir de {enClair(ajouterJours(aujourdhui, 1))}.</p>
        )}
        {n === 6 && !r5?.sansAide && <p className="avis">Réussis d’abord le niveau 5 sans aide : c’est la moitié du chemin vers « acquis ».</p>}
        <label className="rang"><input type="checkbox" checked={papier} onChange={(e) => setPapier(e.target.checked)} /> Mode papier : ni couleurs, ni exécution avant la fin</label>
        {n === 5 && (
          <div className="pile serre">
            {m.ecrire.indices.slice(0, indices).map((x, i) => <p key={x} className="avis"><strong>Indice {i + 1}.</strong> {x}</p>)}
            {indices < 3 && <div><button type="button" className="btn" onClick={() => { setIndices(indices + 1); noterAide() }}>Voir l’indice {indices + 1} sur 3</button></div>}
          </div>
        )}
        {piege && <p className="avis"><strong>Piste.</strong> {piege}</p>}
        <div className="pile serre">
          <div>
            <button type="button" className="btn discret" disabled={!essaye} onClick={() => { setCorrection(!correction); if (!r?.sansAide || n === 6) noterAide() }}>
              {correction ? 'Cacher la correction' : 'Voir la correction'}
            </button>
            {!essaye && <span className="source"> après un premier essai</span>}
          </div>
          {correction && <><Code langage={m.langage}>{ex.solution}</Code><Etiquette texte={n === 5 ? m.etiquette : 'Entraînement créé'} /></>}
        </div>
        {aide && <p className="source">Aide utilisée aujourd’hui : une réussite comptera « avec aide ». Demain, la page sera blanche et tu pourras réussir sans aide.</p>}
        <p className="source">{n === 5 ? citer(m.source) : 'Entraînement créé pour ce site, à partir de la même idée.'}<br />{td.execution}</p>
      </div>
      <div className="pile">
        <ZoneCode langage={m.langage} ex={ex} code={code} papier={papier} fini={fini}
          setCode={(c) => changer((e) => ({ ...e, brouillons: { ...e.brouillons, [cle]: c } }))} />
        {n === 6 && r?.sansAide && statut(etat, m.id) === 'acquis' && <p className="verdict juste"><strong>Code acquis.</strong> Tu l’as écrit sans aide à deux jours différents.</p>}
      </div>
    </div>
  )
}
