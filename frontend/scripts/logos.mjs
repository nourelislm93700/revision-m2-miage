// Remplit les logos des schémas avec les tracés officiels de Simple Icons.
// Dans un SVG : <path data-logo="apachekafka" transform="translate(40 60) scale(1.5)"/>, puis « npm run logos ».
import { globSync, readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import * as icones from 'simple-icons'

export const logos = new Map(Object.values(icones).filter((i) => i?.slug).map((i) => [i.slug, i]))
/** Même nom, autre marque : la compagnie aérienne et une autre société. */
export const interdits = ['delta', 'yolo']

export function remplir(svg) {
  return svg.replace(/<path\b[^>]*\bdata-logo="([^"]*)"[^>]*\/>/g, (balise, nom) => {
    const logo = logos.get(nom)
    if (!logo || interdits.includes(nom)) throw new Error(`Logo inconnu : ${nom}. Écris le nom en texte, sans logo.`)
    const attributs = balise.slice(5, -2).replace(/\s(d|fill)="[^"]*"/g, '').trimEnd()
    return `<path${attributs} fill="#${logo.hex}" d="${logo.path}"/>`
  })
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const f of globSync('../content/*/schemas/*.svg')) {
    const avant = readFileSync(f, 'utf8')
    const apres = remplir(avant)
    if (apres !== avant) {
      writeFileSync(f, apres)
      console.log(`Logos ajoutés : ${f}`)
    }
  }
}
