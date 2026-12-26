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

const realisateurs = ['Paul Vernier', 'Inès Caron', 'Tomás Rey', 'Mina Sato', 'Jonas Weber', 'Clara Diop', 'Leo Marchetti']

/** 400 films pour le TP1 : assez de votes et de films par genre pour les seuils du sujet. */
function filmsTp1(): Doc[] {
  const tirer = hasard(21)
  return Array.from({ length: 400 }, (_, i) => {
    const g = genres.filter((_, k) => tirer(6) <= (k === 0 ? 3 : 1)).slice(0, 3)
    const annee = 1990 + tirer(12)
    const film: Doc = {
      _id: `m${String(i + 1).padStart(3, '0')}`,
      title: `${debuts[i % 6]} ${fins[Math.floor(i / 6) % 10]}${i < 60 ? '' : ` ${Math.floor(i / 60) + 1}`}`,
      year: annee,
      runtime: 80 + tirer(70),
      genres: g.length ? g : ['Drama'],
      cast: acteurs.filter(() => tirer(3) === 0).slice(0, 3),
      directors: realisateurs.filter(() => tirer(6) === 0).slice(0, 2),
      imdb: { rating: Math.round((4.6 + ((i * 37) % 400) * 0.0115) * 1000) / 1000, votes: 500 + tirer(1500) * 100, id: 2000 + i },
      released: new Date(Date.UTC(annee, i % 12, 1 + i % 28)),
    }
    if (i % 25 === 13) delete (film.imdb as Doc).rating
    for (const c of ['cast', 'directors']) if (!(film[c] as string[]).length) delete film[c]
    return film
  })
}

const stations = [[518, 'E 39 St & 2 Ave', -73.973, 40.748], [433, 'E 13 St & Avenue A', -73.981, 40.73], [293, 'Lafayette St & E 8 St', -73.991, 40.73], [402, 'Broadway & E 22 St', -73.99, 40.74]] as const
const lieu = (s: (typeof stations)[number]) => ({ type: 'Point', coordinates: [s[2], s[3]] })

/** 80 trajets inventés, avec les champs de sample_training.trips. */
const trajets = (): Doc[] => {
  const tirer = hasard(11)
  return Array.from({ length: 80 }, (_, i) => {
    const [dep, arr] = [stations[Math.min(tirer(6), 3)], stations[tirer(4)]]
    return {
      _id: `t${String(i + 1).padStart(2, '0')}`,
      bikeid: 14700 + tirer(12),
      'start station id': dep[0],
      'start station name': dep[1],
      'start station location': lieu(dep),
      'end station id': arr[0],
      'end station name': arr[1],
      'end station location': lieu(arr),
      'start time': new Date(Date.UTC(2016, 0, 1 + i % 5, i % 24, i % 60)),
      tripduration: 120 + tirer(1500),
      usertype: tirer(5) === 0 ? 'Customer' : 'Subscriber',
    }
  })
}

export const jeuxMongo: Record<string, () => Record<string, Doc[]>> = {
  mflix: () => ({ movies: films() }),
  mflix400: () => ({ movies: filmsTp1() }),
  trips: () => ({ trips: trajets() }),
  /** Le même jeu, avec la collection stations déjà construite. */
  velos: () => ({ trips: trajets(), stations: stations.map((s) => ({ _id: s[0], name: s[1], location: lieu(s) })) }),
  vide: () => ({}),
}
