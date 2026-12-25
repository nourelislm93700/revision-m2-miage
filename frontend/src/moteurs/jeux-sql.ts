import type { Database } from 'sql.js'
import { executerDialecte, installer, preparerCompte, type Dialecte } from './dialecte.ts'
import { boutique, cinedata, concerts, etapes, velos } from './jeux-analyse.ts'

/** Générateur pseudo-aléatoire à graine fixe : tout le monde a les mêmes données. */
function alea(graine: number) {
  let a = graine
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const films: [string, string][] = [
  ['Matrix, The (1999)', 'Action|Sci-Fi|Thriller'], ['Toy Story (1995)', 'Adventure|Animation|Children|Comedy|Fantasy'],
  ['Pulp Fiction (1994)', 'Comedy|Crime|Drama|Thriller'], ['Forrest Gump (1994)', 'Comedy|Drama|Romance|War'],
  ['Shawshank Redemption, The (1994)', 'Crime|Drama'], ['Silence of the Lambs, The (1991)', 'Crime|Horror|Thriller'],
  ['Star Wars: Episode IV - A New Hope (1977)', 'Action|Adventure|Sci-Fi'], ['Jurassic Park (1993)', 'Action|Adventure|Sci-Fi|Thriller'],
  ['Braveheart (1995)', 'Action|Drama|War'], ['Fight Club (1999)', 'Action|Crime|Drama|Thriller'], ["Schindler's List (1993)", 'Drama|War'],
  ['Terminator 2: Judgment Day (1991)', 'Action|Sci-Fi'], ['Usual Suspects, The (1995)', 'Crime|Mystery|Thriller'],
  ['Apollo 13 (1995)', 'Adventure|Drama|IMAX'], ['Seven (a.k.a. Se7en) (1995)', 'Mystery|Thriller'], ['American Beauty (1999)', 'Drama|Romance'],
  ['Fugitive, The (1993)', 'Thriller'], ['Sixth Sense, The (1999)', 'Drama|Horror|Mystery'], ['Aladdin (1992)', 'Adventure|Animation|Children|Comedy|Musical'],
  ['Twelve Monkeys (1995)', 'Mystery|Sci-Fi|Thriller'], ['Lion King, The (1994)', 'Adventure|Animation|Children|Drama|Musical'],
  ['Independence Day (1996)', 'Action|Adventure|Sci-Fi|Thriller'], ['Batman (1989)', 'Action|Crime|Thriller'], ['Fargo (1996)', 'Comedy|Crime|Drama|Thriller'],
  ['Matrix Reloaded, The (2003)', 'Action|Adventure|Sci-Fi|Thriller'], ['Matrix Revolutions, The (2003)', 'Action|Adventure|Sci-Fi|Thriller'],
  ['Godfather, The (1972)', 'Crime|Drama'], ['Memento (2000)', 'Mystery|Thriller'], ['Shrek (2001)', 'Adventure|Animation|Children|Comedy|Fantasy|Romance'],
  ['Gladiator (2000)', 'Action|Adventure|Drama'], ['Alien (1979)', 'Horror|Sci-Fi'], ['Titanic (1997)', 'Drama|Romance'], ['Speed (1994)', 'Action|Romance|Thriller'],
  ['Mission: Impossible (1996)', 'Action|Adventure|Mystery|Thriller'], ['Groundhog Day (1993)', 'Comedy|Fantasy|Romance'], ['Up (2009)', 'Adventure|Animation|Children|Drama'],
  ['Inception (2010)', 'Action|Crime|Drama|Mystery|Sci-Fi|Thriller'], ['WALL·E (2008)', 'Adventure|Animation|Children|Romance|Sci-Fi'], ['Casablanca (1942)', 'Drama|Romance'],
  ['Psycho (1960)', 'Crime|Horror'], ['Goodfellas (1990)', 'Crime|Drama'], ['Jaws (1975)', 'Action|Horror'], ['Big Lebowski, The (1998)', 'Comedy|Crime'],
  ['Dumb & Dumber (1994)', 'Adventure|Comedy'],
]
const genres = ['Action', 'Comedy', 'Drama', 'Horror', 'Romance', 'Sci-Fi', 'Thriller']
const themes = ['Histoire', 'Science', 'Humour', 'Sport', 'Musique', 'Technique']
const mots = ['sci-fi', 'atmospheric', 'action', 'comedy', 'surreal', 'funny', 'twist ending', 'classic', 'visually appealing', 'dark comedy', 'thought-provoking', 'space', 'crime', 'based on a book', 'quirky', 'romance', 'dystopia', 'psychology', 'violence', 'superhero', 'time travel', 'animation', 'mafia', 'music', 'boring', 'robots']

export interface Tableau {
  colonnes: string[]
  lignes: (string | number | null)[][]
}

export interface Table { nom: string; ddl: string; lignes: (string | number | null)[][] }

function movielens(graine: number): Table[] {
  const r = alea(graine)
  const movie: Table['lignes'] = []
  for (let i = 0; i < 160; i++) {
    const [titre, g] = films[i] ?? [`Film d’essai ${i + 1} (${1960 + Math.floor(r() * 60)})`, [...new Set([genres[Math.floor(r() * 7)], genres[Math.floor(r() * 7)]])].sort().join('|')]
    movie.push([i + 1, titre, g])
  }
  // Les 24 premiers films dépassent 1 000 notes, les 20 suivants 500 : les seuils du TP gardent leur sens.
  const combien = (i: number) => (i < 24 ? 1400 - 16 * i : i < 44 ? 960 - 22 * (i - 24) : i < 154 ? 64 - Math.floor((i - 44) / 2) : 0)
  const humeur = Array.from({ length: 1600 }, () => (r() - 0.5) * 1.4)
  const rating: Table['lignes'] = []
  for (let i = 0; i < 160; i++) {
    const qualite = 2.6 + r() * 1.9
    const n = combien(i)
    const saut = [7, 11, 13, 17, 19, 23][Math.floor(r() * 6)]
    const debut = Math.floor(r() * 1570)
    for (let k = 0; k < n; k++) {
      // Trente cinéphiles notent presque tout : certains utilisateurs dépassent 100 films.
      const u = k < 30 ? k + 1 : 31 + ((debut + (k - 30) * saut) % 1570)
      const note = Math.max(0.5, Math.min(5, Math.round((qualite + humeur[u - 1] + (r() - 0.5) * 2.4) * 2) / 2))
      rating.push([u, i + 1, note, 1_100_000_000 + Math.floor(r() * 4e8)])
    }
  }
  const tag: Table['lignes'] = []
  mots.forEach((m, k) => {
    for (let j = 0; j < 110 - 4 * k; j++) tag.push([1 + Math.floor(r() * 1600), 1 + Math.floor(r() * 60), m, 1_200_000_000 + Math.floor(r() * 3e8)])
  })
  const link = movie.map(([id]) => [id, 100000 + Number(id) * 37, Number(id) % 9 === 0 ? null : 600 + Number(id)])
  return [
    { nom: 'movie', ddl: 'movieId INTEGER PRIMARY KEY, title TEXT NOT NULL, genres TEXT', lignes: movie },
    { nom: 'rating', ddl: 'userId INTEGER NOT NULL, movieId INTEGER NOT NULL REFERENCES movie(movieId), rating NUMERIC NOT NULL, timestamp INTEGER NOT NULL', lignes: rating },
    { nom: 'tag', ddl: 'userId INTEGER NOT NULL, movieId INTEGER NOT NULL REFERENCES movie(movieId), tag TEXT, timestamp INTEGER NOT NULL', lignes: tag },
    { nom: 'link', ddl: 'movieId INTEGER PRIMARY KEY REFERENCES movie(movieId), imdbId INTEGER, tmdbId INTEGER', lignes: link as Table['lignes'] },
  ]
}

function podcasts(graine: number): Table[] {
  const r = alea(graine)
  const podcast: Table['lignes'] = []
  for (let i = 1; i <= 40; i++) {
    const t = [...new Set([themes[Math.floor(r() * 6)], themes[Math.floor(r() * 6)]])].join('|')
    podcast.push([i, `Podcast ${String(i).padStart(2, '0')} : ${t.split('|')[0].toLowerCase()}`, t])
  }
  const avis: Table['lignes'] = []
  podcast.forEach(([id], i) => {
    const q = 5 + r() * 4
    for (let k = 0; k < (i < 36 ? 130 - 3 * i : 0); k++) avis.push([k < 12 ? k + 1 : 13 + ((i * 5 + k * 3) % 288), id, Math.max(1, Math.min(10, Math.round(q + (r() - 0.5) * 5))), 5 + Math.floor(r() * 85)])
  })
  const motcle: Table['lignes'] = []
  mots.slice(0, 12).forEach((m, k) => {
    for (let j = 0; j < 40 - 3 * k; j++) motcle.push([1 + Math.floor(r() * 40), m])
  })
  return [
    { nom: 'podcast', ddl: 'podcastId INTEGER PRIMARY KEY, titre TEXT NOT NULL, themes TEXT', lignes: podcast },
    { nom: 'avis', ddl: 'auditeurId INTEGER NOT NULL, podcastId INTEGER NOT NULL REFERENCES podcast(podcastId), note INTEGER NOT NULL, minutes INTEGER NOT NULL', lignes: avis },
    { nom: 'motcle', ddl: 'podcastId INTEGER NOT NULL REFERENCES podcast(podcastId), mot TEXT NOT NULL', lignes: motcle },
  ]
}

export interface Jeu {
  description: string
  tables: (graine: number) => Table[]
  /** Commandes propres à une plateforme, simulées. */
  dialecte?: Dialecte
  /** Fichiers déposés dans le stage. */
  fichiers?: (graine: number) => Record<string, string>
  /** Étapes du TP déjà faites avant l'exercice. */
  preparer?: string
  /** Tables créées par `preparer`, pour l'affichage. */
  preparees?: { nom: string; colonnes: string[] }[]
}

export const jeuxSql: Record<string, Jeu> = {
  movielens: { description: 'Données créées pour le site, au format de MovieLens 25M : 160 films, 1 600 utilisateurs, environ 48 000 notes.', tables: movielens },
  podcasts: { description: 'Données créées pour le site : 40 podcasts, 300 auditeurs.', tables: podcasts },
  vide: { description: 'Base vide.', tables: () => [] },
  ...etapes('miageshop', boutique),
  ...etapes('locavelo', velos),
  ...cinedata,
  ...concerts,
}

/** Deux graines : la seconde vérifie que la requête ne dépend pas des valeurs affichées. */
export const graines = [2027, 105]

export function remplir(db: Database, jeu: string, graine: number) {
  const def = jeuxSql[jeu]
  if (!def) throw new Error(`Jeu de données inconnu : ${jeu}`)
  db.run('PRAGMA foreign_keys = ON; BEGIN')
  for (const t of def.tables(graine)) {
    db.run(`CREATE TABLE ${t.nom} (${t.ddl})`)
    const st = db.prepare(`INSERT INTO ${t.nom} VALUES (${t.lignes[0].map(() => '?').join(',')})`)
    for (const l of t.lignes) st.run(l)
    st.free()
  }
  db.run('COMMIT')
  if (def.dialecte) {
    installer(db)
    preparerCompte(db, def.fichiers?.(graine) ?? {})
    if (def.preparer) executerDialecte(db, def.preparer, def.dialecte)
  }
}

/** Tables visibles au départ, y compris celles que les étapes précédentes ont créées. */
export function schemaSql(jeu: string): { nom: string; colonnes: string[] }[] {
  const { tables, preparees = [] } = jeuxSql[jeu]
  return [...tables(1).map((t) => ({ nom: t.nom, colonnes: t.ddl.split(', ').map((c) => c.split(' ')[0]) })), ...preparees]
}
