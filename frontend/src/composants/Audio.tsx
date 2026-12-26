import { useEffect, useRef, useState } from 'react'
import { changerAudio, useAudio } from '../audio/preferences.ts'
import { jouer } from '../audio/sons.ts'
import { choisirVoix, parler, personnages, taire, voixPossible } from '../audio/voix.ts'

/** Bouton qui lit un texte à voix haute, avec la voix choisie dans les réglages. */
export function Ecouter({ texte }: { texte: string }) {
  const [enCours, setEnCours] = useState(false)
  const { voix } = useAudio()
  const actif = useRef(false)
  // Changer de page ou de texte arrête cette lecture, sans couper un commentaire du personnage.
  useEffect(() => () => { if (actif.current) taire() }, [texte])
  if (!voixPossible()) return null
  return (
    <button type="button" className="btn" onClick={() => {
      if (enCours) return taire()
      actif.current = true
      setEnCours(true)
      parler(texte, () => { actif.current = false; setEnCours(false) })
    }}>{enCours ? 'Arrêter la lecture' : `Écouter avec ${personnages[voix].nom}`}</button>
  )
}

export function ReglagesAudio() {
  const p = useAudio()
  const [voix, setVoix] = useState(() => (voixPossible() ? speechSynthesis.getVoices() : []))
  // Les navigateurs chargent leurs voix un peu après la page.
  useEffect(() => {
    if (!voixPossible()) return
    const lire = () => setVoix(speechSynthesis.getVoices())
    speechSynthesis.addEventListener?.('voiceschanged', lire)
    return () => speechSynthesis.removeEventListener?.('voiceschanged', lire)
  }, [])
  useEffect(() => taire, [])
  const trouvee = choisirVoix(voix, p.voix)
  return (
    <section className="pile serre">
      <h2>Sons et voix</h2>
      <label><input type="checkbox" checked={p.sons} onChange={(e) => { changerAudio({ sons: e.target.checked }); if (e.target.checked) jouer('juste') }} /> Sons des quiz et des jeux</label>
      {voixPossible() ? <>
        <label><input type="checkbox" checked={p.commentaires} onChange={(e) => { changerAudio({ commentaires: e.target.checked }); if (!e.target.checked) taire() }} /> Commenter mes réponses à voix haute</label>
        <fieldset className="rang"><legend>Voix</legend>
          {(['cj', 'lucia'] as const).map((id) => <label key={id}><input type="radio" name="voix" checked={p.voix === id} onChange={() => { taire(); changerAudio({ voix: id }) }} /> {personnages[id].nom}</label>)}
          <button type="button" className="btn" onClick={() => parler(`Ici ${personnages[p.voix].nom}. ${personnages[p.voix].repliques.juste[0]}`)}>Essayer</button>
        </fieldset>
        <p className="source">{trouvee ? `Voix de synthèse de ton appareil : ${trouvee.name}.` : 'Aucune voix française trouvée sur cet appareil. Ajoute-en une dans les réglages de ton système.'} Ce ne sont pas les voix des acteurs.</p>
      </> : <p className="source">Ce navigateur ne sait pas lire à voix haute.</p>}
    </section>
  )
}
