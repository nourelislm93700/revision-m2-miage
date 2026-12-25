import { marked } from 'marked'
import { useMemo } from 'react'
import { colorier } from './couleurs.ts'

marked.use({ renderer: { code: ({ text, lang }) => `<pre class="code" tabindex="0">${colorier(text, lang || undefined)}</pre>` } })

/** Bloc de code coloré. Sans langage précisé, il est deviné. */
export function Code({ children, langage }: { children: string; langage?: string }) {
  const html = useMemo(() => colorier(children, langage), [children, langage])
  return <pre className="code" tabIndex={0} dangerouslySetInnerHTML={{ __html: html }} />
}

/** Texte du contenu (écrit dans le dépôt, donc de confiance). */
export function Md({ children }: { children: string }) {
  const html = useMemo(() => (marked.parse(children, { async: false }) as string).replaceAll('<table>', '<div class="defile"><table>').replaceAll('</table>', '</table></div>'), [children])
  return <div className="md" dangerouslySetInnerHTML={{ __html: html }} />
}

export function Etiquette({ texte }: { texte: string }) {
  const detail: Record<string, string> = {
    'Correction générée': 'Correction générée : le professeur n’a pas fourni de corrigé pour cette question.',
    'Corrigé du professeur': 'D’après l’énoncé ou le corrigé du professeur.',
  }
  return <p className="source">{detail[texte] ?? texte}</p>
}

export interface Station {
  nom: string
  etat: 'fait' | 'aide' | 'libre'
}

export function Reseau({ stations, courant, choisir }: { stations: Station[]; courant: number; choisir: (i: number) => void }) {
  return (
    <ol className="reseau" style={{ '--n': stations.length } as React.CSSProperties}>
      {stations.map((s, i) => (
        <li key={s.nom} className={s.etat === 'libre' ? '' : `fait ${s.etat}`}>
          <button type="button" aria-current={i === courant ? 'step' : undefined} aria-label={`${s.nom}${s.etat === 'fait' ? ', réussi' : s.etat === 'aide' ? ', réussi avec aide' : ''}`} onClick={() => choisir(i)}>
            {s.nom}
          </button>
        </li>
      ))}
    </ol>
  )
}
