/** Films inventés, avec la même forme que sample_mflix.movies (champs imbriqués et tableaux). */
const genres = ['Drama', 'Sci-Fi', 'Action', 'Adventure', 'Comedy', 'Crime']
const acteurs = ['Lina Morel', 'Omar Keita', 'Sofia Brandt', 'Hugo Lang', 'Aya Tanaka', 'Marco Rinaldi', 'Nadia Benali']
const debuts = ['Le Dernier', 'La Nuit du', 'Les Ombres du', 'Retour au', 'Le Secret du', 'Au Bord du']
const fins = ['Phare', 'Désert', 'Glacier', 'Canal', 'Volcan', 'Verger', 'Port', 'Tunnel', 'Plateau', 'Marais']

/** Hasard reproductible (mulberry32) : les mêmes documents à chaque visite. */
const hasard = (graine: number) => (n: number) => {
  graine = Math.imul(graine + 0x6d2b79f5, 1)
  let t = Math.imul(graine ^ (graine >>> 15), 1 | graine)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) % n
}

export interface Doc { [champ: string]: unknown }

function films(): Doc[] {
  const tirer = hasard(8)
  return Array.from({ length: 60 }, (_, i) => {
    const g = genres.filter((_, k) => tirer(6) <= (k === 0 ? 3 : 1)).slice(0, 3)
    const film: Doc = {
      _id: `f${String(i + 1).padStart(2, '0')}`,
      title: `${debuts[i % 6]} ${fins[Math.floor(i / 6)]}`,
      year: 1996 + tirer(10),
      runtime: 80 + tirer(70),
      genres: g.length ? g : ['Drama'],
      cast: acteurs.filter(() => tirer(3) === 0).slice(0, 3),
      // Notes toutes différentes : un tri n'a jamais d'égalité.
      imdb: { rating: Math.round((5 + ((i * 37) % 60) * 0.075) * 1000) / 1000, votes: 500 + tirer(300) * 100, id: 1000 + i },
      released: new Date(Date.UTC(1996 + i % 10, i % 12, 1 + i % 28)),
    }
    // Comme dans le vrai jeu : tous les documents n'ont pas les mêmes champs.
    if (i % 20 === 13) delete (film.imdb as Doc).rating
    if (!(film.cast as string[]).length) delete film.cast
    return film
  })
}

const trajets = (): Doc[] => {
  const stations = [[518, 'E 39 St & 2 Ave'], [433, 'E 13 St & Avenue A'], [293, 'Lafayette St & E 8 St'], [402, 'Broadway & E 22 St']] as const
  const tirer = hasard(11)
  return Array.from({ length: 80 }, (_, i) => {
    const [dep, arr] = [stations[Math.min(tirer(6), 3)], stations[tirer(4)]]
    return {
      _id: `t${String(i + 1).padStart(2, '0')}`,
      bikeid: 14700 + tirer(12),
      'start station id': dep[0],
      'start station name': dep[1],
      'end station id': arr[0],
      'end station name': arr[1],
      'start time': new Date(Date.UTC(2016, 0, 1 + i % 5, i % 24, i % 60)),
      tripduration: 120 + tirer(1500),
      usertype: tirer(5) === 0 ? 'Customer' : 'Subscriber',
    }
  })
}

export const jeuxMongo: Record<string, () => Record<string, Doc[]>> = {
  mflix: () => ({ movies: films() }),
  trips: () => ({ trips: trajets() }),
  vide: () => ({}),
}
