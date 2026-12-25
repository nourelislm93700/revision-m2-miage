import { useState } from 'react'

const parts = [['bonjour monde', 'bonjour'], ['monde hadoop'], ['bonjour hadoop', 'hadoop']]
const etapes = [
  ['textFile', 'Un RDD de lignes, réparti en 3 partitions.'],
  ['flatMap', 'Chaque ligne donne plusieurs mots, dans la même partition.'],
  ['map', 'Chaque mot devient une paire (mot, 1), toujours sur place.'],
  ['agrégation locale', 'reduceByKey additionne d’abord dans chaque partition, comme un Combiner.'],
  ['shuffle', 'Les paires de même clé partent vers la même partition. C’est la seule étape qui utilise le réseau.'],
  ['reduceByKey', 'Les totaux partiels sont additionnés : un résultat par mot.'],
]

const compter = (xs: [string, number][]) => {
  const m = new Map<string, number>()
  for (const [k, n] of xs) m.set(k, (m.get(k) ?? 0) + n)
  return [...m]
}
const texte = ([k, n]: [string, number]) => `(${k}, ${n})`

function etat(e: number): string[][] {
  if (e === 0) return parts
  const mots = parts.map((p) => p.flatMap((l) => l.split(' ')))
  if (e === 1) return mots
  const paires = mots.map((p) => p.map((m): [string, number] => [m, 1]))
  if (e === 2) return paires.map((p) => p.map(texte))
  const local = paires.map(compter)
  if (e === 3) return local.map((p) => p.map(texte))
  const dest = (k: string) => (k === 'monde' ? 1 : 0)
  const recu = [0, 1].map((d) => local.flat().filter(([k]) => dest(k) === d))
  return (e === 4 ? recu : recu.map(compter)).map((p) => p.map(texte))
}

export function WordCount() {
  const [e, setE] = useState(0)
  const p = etat(e)
  return (
    <figure className="panneau pile">
      <figcaption><h2>Word Count, pas à pas</h2></figcaption>
      <p aria-live="polite"><strong>{e + 1}. {etapes[e][0]}.</strong> {etapes[e][1]}</p>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${p.length}, minmax(0, 1fr))`, gap: '0.7rem' }}>
        {p.map((x, i) => (
          <div key={i} style={{ borderTop: `8px solid ${e >= 4 ? 'var(--encre)' : 'var(--ligne)'}`, background: 'var(--fond)', padding: '0.6rem', minHeight: '9.5rem' }}>
            <strong>{e >= 4 ? 'Stage 2' : 'Stage 1'}, P{i + 1}</strong>
            <ul>{x.map((y, j) => <li key={j} style={{ fontFamily: 'var(--mono)', fontSize: '0.86rem', overflowWrap: 'anywhere' }}>{y}</li>)}</ul>
          </div>
        ))}
      </div>
      <div className="rang">
        <button type="button" className="btn" disabled={e === 0} onClick={() => setE(e - 1)}>Étape précédente</button>
        <button type="button" className="btn fort" disabled={e === etapes.length - 1} onClick={() => setE(e + 1)}>Étape suivante</button>
      </div>
    </figure>
  )
}
