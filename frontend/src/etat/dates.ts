/** Jour local au format AAAA-MM-JJ. */
export function jour(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function ajouterJours(depart: string, n: number): string {
  const [a, m, j] = depart.split('-').map(Number)
  return jour(new Date(a, m - 1, j + n))
}

/** Nombre de nuits entre aujourd'hui et la date. */
export function joursAvant(date: string, aujourdhui = jour()): number {
  const t = (s: string) => {
    const [a, m, j] = s.slice(0, 10).split('-').map(Number)
    return Date.UTC(a, m - 1, j)
  }
  return Math.round((t(date) - t(aujourdhui)) / 86_400_000)
}

export const enClair = (date: string) =>
  new Date(`${date.slice(0, 10)}T12:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
