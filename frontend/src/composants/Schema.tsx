import { useEffect, useState } from 'react'

/** content/<matière>/schemas/<id de section>.svg s'affiche tout seul dans la section du même nom. */
const fichiers = import.meta.glob<string>('../../../content/*/schemas/*.svg', { query: '?raw', import: 'default' })

export function Schema({ matiere, section }: { matiere: string; section: string }) {
  const charger = fichiers[`../../../content/${matiere}/schemas/${section}.svg`]
  const [image, setImage] = useState<{ url: string; titre: string; detail: string } | null>(null)
  useEffect(() => {
    let garde = true
    setImage(null)
    void charger?.().then((svg) => {
      const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
      const lire = (balise: string) => doc.querySelector(`svg > ${balise}`)?.textContent?.trim() ?? ''
      if (garde) setImage({ url: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, titre: lire('title'), detail: lire('desc') })
    })
    return () => { garde = false }
  }, [charger])
  if (!image) return null
  return (
    <figure className="schema pile serre">
      <a href={image.url} download={`${section}.svg`} aria-label={`Télécharger le schéma : ${image.titre}`}><img src={image.url} alt={image.detail} /></a>
      <figcaption className="source">{image.titre}</figcaption>
      <details><summary>Lire le schéma en texte</summary><p>{image.detail}</p></details>
    </figure>
  )
}
