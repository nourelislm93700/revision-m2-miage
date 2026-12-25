export interface Cellule {
  id: string
  type: 'code' | 'texte'
  source: string
}

export function versIpynb(cellules: Cellule[]): string {
  const lignes = (s: string) => s.split('\n').map((l, i, t) => (i < t.length - 1 ? `${l}\n` : l))
  return JSON.stringify(
    {
      nbformat: 4, nbformat_minor: 5,
      metadata: { language_info: { name: 'python' } },
      cells: cellules.map((c) => ({ id: c.id.slice(0, 64), cell_type: c.type === 'code' ? 'code' : 'markdown', metadata: {}, source: lignes(c.source), ...(c.type === 'code' ? { outputs: [], execution_count: null } : {}) })),
    },
    null, 1,
  )
}

export function depuisIpynb(texte: string): Cellule[] {
  let nb: { cells?: { cell_type?: string; source?: string | string[] }[] }
  try {
    nb = JSON.parse(texte)
  } catch {
    throw new Error('Ce fichier n’est pas un notebook lisible.')
  }
  if (!Array.isArray(nb?.cells)) throw new Error('Ce fichier ne contient aucune cellule.')
  // Le HTML des cellules importées est neutralisé : le fichier peut venir d'ailleurs.
  const neutre = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replace(/\]\(\s*(?:javascript|data|vbscript):/gi, '](#')
  return nb.cells.filter((c) => c.cell_type === 'code' || c.cell_type === 'markdown').map((c, i) => {
    const source = Array.isArray(c.source) ? c.source.join('') : String(c.source ?? '')
    return c.cell_type === 'code' ? { id: `i${i}-${Date.now()}`, type: 'code', source } : { id: `i${i}-${Date.now()}`, type: 'texte', source: neutre(source) }
  })
}
