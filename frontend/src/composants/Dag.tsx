import { useState } from 'react'

const larges = new Set(['reduceByKey', 'sortBy', 'distinct'])
const options = ['flatMap', 'filter', 'map', 'reduceByKey', 'mapValues', 'distinct', 'sortBy']

/** Coupe la chaîne en stages à chaque shuffle et compte une tâche par partition. */
export function analyser(chaine: string[], blocs: number, reduits: number) {
  const stages: { ops: string[]; taches: number }[] = [{ ops: ['textFile'], taches: blocs }]
  for (const op of chaine) {
    if (larges.has(op)) stages.push({ ops: [op], taches: op === 'reduceByKey' ? reduits : stages.at(-1)!.taches })
    else stages.at(-1)!.ops.push(op)
  }
  return { stages, taches: stages.reduce((s, x) => s + x.taches, 0) }
}

export function Dag() {
  const [chaine, setChaine] = useState(['flatMap', 'map', 'reduceByKey'])
  const [blocs, setBlocs] = useState(8)
  const [reduits, setReduits] = useState(4)
  const { stages, taches } = analyser(chaine, blocs, reduits)
  const pas = 112
  let x = 34
  const points = stages.flatMap((s, i) => s.ops.map((op) => ({ op, x: (x += pas) - pas, y: 40 + i * 84, stage: i })))
  const l = x + 60
  const h = 40 + stages.length * 84 - 20
  return (
    <figure className="panneau pile">
      <figcaption><h2>Compose un traitement, regarde les stages</h2></figcaption>
      <p>Un shuffle fait changer de ligne : le stage suivant ne démarre qu’une fois le précédent terminé.</p>
      <div className="defile" tabIndex={0}>
        <svg viewBox={`0 0 ${l} ${h}`} style={{ minWidth: Math.min(l, 760), width: '100%', maxHeight: '24rem' }} role="img" aria-label={`${stages.length} stages : ${stages.map((s, i) => `stage ${i + 1}, ${s.ops.join(', ')}, ${s.taches} tâches`).join(' ; ')}`}>
          {points.slice(1).map((p, i) => {
            const a = points[i]
            const shuffle = a.stage !== p.stage
            return <path key={i} d={shuffle ? `M${a.x} ${a.y} C${a.x + 60} ${a.y} ${p.x - 60} ${p.y} ${p.x} ${p.y}` : `M${a.x} ${a.y} H${p.x}`} fill="none" stroke={shuffle ? 'var(--gris)' : 'var(--ligne)'} strokeWidth={shuffle ? 4 : 8} strokeDasharray={shuffle ? '7 6' : undefined} />
          })}
          {points.map((p, i) => (
            <g key={i}>
              <circle cx={p.x} cy={p.y} r="10" fill="var(--carte)" stroke="var(--encre)" strokeWidth="6" />
              <text x={p.x} y={p.y + 30} textAnchor="middle" fill="var(--encre)" fontSize="14" fontWeight="650">{p.op}</text>
            </g>
          ))}
        </svg>
      </div>
      <p aria-live="polite"><strong>1 job, {stages.length} stage{stages.length > 1 ? 's' : ''}, {taches} tâches</strong> ({stages.map((s) => s.taches).join(' + ')}) au moment du collect().{chaine.includes('sortBy') && ' Dans le vrai Spark, sortBy lance aussi un petit job pour échantillonner les clés.'}</p>
      <div className="rang">
        {options.map((o) => <button key={o} type="button" className="btn" disabled={chaine.length >= 7} onClick={() => setChaine([...chaine, o])}>+ {o}</button>)}
        <button type="button" className="btn discret" disabled={!chaine.length} onClick={() => setChaine(chaine.slice(0, -1))}>Retirer la dernière</button>
      </div>
      <div className="rang">
        <label>Blocs HDFS en entrée : <strong>{blocs}</strong><br /><input type="range" min="1" max="40" value={blocs} onChange={(e) => setBlocs(+e.target.value)} /></label>
        <label>Partitions après reduceByKey : <strong>{reduits}</strong><br /><input type="range" min="1" max="20" value={reduits} onChange={(e) => setReduits(+e.target.value)} /></label>
      </div>
    </figure>
  )
}
