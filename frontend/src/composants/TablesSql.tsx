import { useMemo } from 'react'
import { jeuxSql, schemaSql } from '../moteurs/jeux-sql.ts'

export function TablesSql({ jeu }: { jeu: string }) {
  const tables = useMemo(() => schemaSql(jeu), [jeu])
  return (
    <div className="pile serre">
      <h3>Tables</h3>
      <ul>{tables.map((t) => <li key={t.nom}><code>{t.nom}({t.colonnes.join(', ')})</code></li>)}</ul>
      <p className="source">{jeuxSql[jeu].description}</p>
    </div>
  )
}
