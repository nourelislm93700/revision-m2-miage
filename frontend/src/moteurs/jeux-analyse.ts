/** Jeux de données créés pour les TP Snowflake et Databricks : mêmes colonnes et mêmes anomalies que les fichiers des sujets, autres valeurs. */
import type { Jeu, Table } from './jeux-sql.ts'

function alea(graine: number) {
  let a = graine
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
type Ligne = Table['lignes'][number]
const deux = (n: number) => String(n).padStart(2, '0')

interface Magasin {
  description: string
  /** Tiers, articles, puis faits. */
  noms: [string, string, string]
  ddl: [string, string, string]
  lignes: (graine: number) => [Ligne[], Ligne[], Ligne[]]
  cible: string
  flux: string
  /** Trois écritures faites après la création du stream. */
  mouvements: string
}

function faits(r: () => number, premier: number, combien: number, tiers: number, articles: number, mois: string, max: number, canaux: string[], fini: string, annule: string): Ligne[] {
  return Array.from({ length: combien }, (_, i) => [
    premier + i, 101 + Math.floor(r() * tiers), 201 + Math.floor(r() * articles), `${mois}-${deux(1 + Math.floor(i / 2))}`,
    1 + Math.floor(r() * max), canaux[Math.floor(r() * canaux.length)], i % 7 === 4 ? annule : fini,
  ])
}

export const boutique: Magasin = {
  description: 'Données créées pour le site, avec les colonnes des fichiers MiageShop.',
  noms: ['customers', 'products', 'orders'],
  ddl: [
    'customer_id NUMBER, customer_name VARCHAR, country VARCHAR, segment VARCHAR',
    'product_id NUMBER, product_name VARCHAR, category VARCHAR, unit_price NUMBER(10,2)',
    'order_id NUMBER, customer_id NUMBER, product_id NUMBER, order_date DATE, quantity NUMBER, channel VARCHAR, status VARCHAR',
  ],
  lignes: (g) => {
    const r = alea(g)
    const clients: Ligne[] = [['Inès Caron', 'France'], ['Marco Villa', 'Italie'], ['Atelier Roux, SARL', 'France'], ['Lea Schmidt', 'Allemagne'], ['Pablo Ortega', 'Espagne'], ['Yanis Kaci', 'France'], ['Clara Petit', 'Belgique']]
      .map(([n, p], i) => [101 + i, n, p, i === 2 || i === 5 ? 'Entreprise' : 'Particulier'])
    const prix = [899, 249, 69.5, 45, 129.9, 19.9]
    const produits: Ligne[] = [['Portable 13', 'Informatique'], ['Ecran 24', 'Informatique'], ['Clavier compact', 'Accessoires'], ['Souris verticale', 'Accessoires'], ['Enceinte', 'Audio'], ['Tapis', 'Accessoires']]
      .map(([n, c], i) => [201 + i, n, c, prix[i] + Math.floor(r() * 20)])
    return [clients, produits, faits(r, 1001, 36, 7, 6, '2026-09', 5, ['WEB', 'STORE', 'APP'], 'COMPLETED', 'CANCELLED')]
  },
  cible: 'orders_curated',
  flux: 'orders_stream',
  mouvements: `INSERT INTO orders VALUES (1101, 103, 205, '2026-09-20', 2, 'APP', 'COMPLETED'), (1102, 105, 202, '2026-09-20', 1, 'WEB', 'COMPLETED');
    UPDATE orders SET status = 'CANCELLED' WHERE order_id = 1002;`,
}

export const velos: Magasin = {
  description: 'Données créées pour le site : location de vélos.',
  noms: ['stations', 'bikes', 'rentals'],
  ddl: [
    'station_id NUMBER, station_name VARCHAR, city VARCHAR, zone VARCHAR',
    'bike_id NUMBER, model VARCHAR, category VARCHAR, hourly_price NUMBER(10,2)',
    'rental_id NUMBER, station_id NUMBER, bike_id NUMBER, rental_date DATE, hours NUMBER, payment VARCHAR, status VARCHAR',
  ],
  lignes: (g) => {
    const r = alea(g + 7)
    const stations: Ligne[] = [['Gare', 'Lyon'], ['Quai, rive gauche', 'Nantes'], ['Université', 'Nanterre'], ['Port', 'Nantes'], ['Parc', 'Lyon']].map(([n, v], i) => [101 + i, n, v, i % 2 ? 'Bord' : 'Centre'])
    const prix = [3, 6.5, 9, 4.5]
    const parc: Ligne[] = [['Ville', 'Classique'], ['Ville E', 'Electrique'], ['Cargo', 'Electrique'], ['Route', 'Classique']].map(([n, c], i) => [201 + i, n, c, prix[i] + Math.floor(r() * 3)])
    return [stations, parc, faits(r, 5001, 30, 5, 4, '2026-06', 8, ['CARTE', 'APPLI', 'ABONNEMENT'], 'FINISHED', 'CANCELLED')]
  },
  cible: 'rentals_curated',
  flux: 'rentals_stream',
  mouvements: `INSERT INTO rentals VALUES (5101, 102, 203, '2026-06-20', 4, 'APPLI', 'FINISHED'), (5102, 104, 201, '2026-06-20', 1, 'CARTE', 'FINISHED');
    UPDATE rentals SET status = 'CANCELLED' WHERE rental_id = 5002;`,
}

const csv = (ddl: string, lignes: Ligne[]) => [ddl.replace(/\(\d+,\d+\)/g, '').split(', ').map((c) => c.split(' ')[0]).join(','), ...lignes.map((l) => l.map((v) => (String(v).includes(',') ? `"${v}"` : v)).join(','))].join('\n')
const champs = (ddl: string) => ddl.split(', ').map((c) => c.split(' ')[0])

/** Le même magasin à quatre moments du TP. */
export function etapes(nom: string, m: Magasin): Record<string, Jeu> {
  const tables = (g: number): Table[] => m.lignes(g).map((lignes, i) => ({ nom: m.noms[i], ddl: m.ddl[i], lignes }))
  const fichiers = (g: number) => Object.fromEntries(tables(g).map((t) => [`${t.nom}.csv`, csv(t.ddl, t.lignes)]))
  const cle = champs(m.ddl[2])[0]
  const curated = `CREATE TABLE ${m.cible} AS SELECT * FROM ${m.noms[2]} WHERE ${cle} < (SELECT MIN(${cle}) + 3 FROM ${m.noms[2]});`
  const base = { dialecte: 'snowflake' as const, fichiers }
  return {
    [`${nom}-compte`]: { ...base, description: 'Compte vide.', tables: () => [] },
    [`${nom}-stage`]: {
      ...base, description: `${m.description} Les tables sont vides, le stage miage_stage contient ${m.noms.map((n) => `${n}.csv`).join(', ')}.`, tables: () => [],
      preparer: `${m.noms.map((n, i) => `CREATE TABLE ${n} (${m.ddl[i]});`).join('\n')} CREATE STAGE miage_stage;`,
      preparees: m.noms.map((n, i) => ({ nom: n, colonnes: champs(m.ddl[i]) })),
    },
    [nom]: { ...base, description: m.description, tables },
    [`${nom}-flux`]: {
      ...base, tables,
      description: `${m.description} Le stream ${m.flux} contient déjà deux ajouts et une modification. ${m.cible} contient trois anciennes lignes.`,
      preparer: `${curated} CREATE STREAM ${m.flux} ON TABLE ${m.noms[2]}; ${m.mouvements}`,
      preparees: [{ nom: m.cible, colonnes: champs(m.ddl[2]) }, { nom: m.flux, colonnes: [...champs(m.ddl[2]), 'METADATA$ACTION', 'METADATA$ISUPDATE'] }],
    },
  }
}

interface Salle { prefixe: string; id: string; jour: string; titre: string; lieu: string; vendu: string; prix: string; titres: [string, number][]; lieux: [string, number][]; mois: string; lettre: string; description: string }

function bronze(d: Salle, g: number): Table[] {
  const r = alea(g)
  const lignes: Ligne[] = []
  for (let i = 1; i <= 90; i++) {
    const [titre, prix] = d.titres[Math.floor(r() * d.titres.length)]
    const [lieu, cap] = d.lieux[Math.floor(r() * d.lieux.length)]
    lignes.push([`${d.lettre}${String(i).padStart(3, '0')}`, `${d.mois}-${deux(1 + Math.floor(r() * 12))}`, titre, lieu, String(cap), String(Math.floor(cap * (0.25 + r() * 0.75))), prix.toFixed(2), 'TERMINEE'])
  }
  // Une anomalie de chaque sorte, à des places qui changent avec la graine.
  const place = Math.floor(r() * 5)
  const casse: [number, Ligne[number]][] = [[1, 'date_invalide'], [2, null], [4, '0'], [5, null], [5, '-5'], [5, '999'], [6, '-3.00'], [7, 'ANNULEE'], [7, 'EN_COURS']]
  casse.forEach(([colonne, valeur], k) => { lignes[place + 9 * k][colonne] = valeur })
  // Trois doublons strictement identiques, comme dans le fichier du sujet.
  for (const k of [20, 43, 71]) lignes.splice(Math.floor(r() * 90), 0, [...lignes[k]])
  return [{ nom: `${d.prefixe}_bronze`, ddl: [d.id, d.jour, d.titre, d.lieu, 'capacite', d.vendu, d.prix, 'statut'].map((c) => `${c} STRING`).join(', '), lignes }]
}

function medaillon(d: Salle): Record<string, Jeu> {
  const base = { dialecte: 'databricks' as const, tables: (g: number) => bronze(d, g), description: d.description }
  const silver = `CREATE OR REPLACE TABLE ${d.prefixe}_silver AS
    SELECT ${d.id}, ${d.jour}, ${d.titre}, ${d.lieu}, capacite, ${d.vendu}, ${d.prix}, statut FROM (
      SELECT ${d.id}, TRY_CAST(${d.jour} AS DATE) AS ${d.jour}, ${d.titre}, ${d.lieu}, TRY_CAST(capacite AS INT) AS capacite, TRY_CAST(${d.vendu} AS INT) AS ${d.vendu}, TRY_CAST(${d.prix} AS DECIMAL(10,2)) AS ${d.prix}, statut,
        ROW_NUMBER() OVER (PARTITION BY ${d.id} ORDER BY ${d.id}) AS rn FROM ${d.prefixe}_bronze)
    WHERE rn = 1 AND ${d.jour} IS NOT NULL AND ${d.titre} IS NOT NULL AND statut = 'TERMINEE' AND capacite > 0 AND ${d.vendu} BETWEEN 0 AND capacite AND ${d.prix} >= 0;`
  return {
    [d.prefixe]: base,
    [`${d.prefixe}-silver`]: { ...base, description: `${d.description} Silver est déjà construite et typée.`, preparer: silver, preparees: [{ nom: `${d.prefixe}_silver`, colonnes: [d.id, d.jour, d.titre, d.lieu, 'capacite', d.vendu, d.prix, 'statut'] }] },
  }
}

export const cinedata = medaillon({
  prefixe: 'cinedata', id: 'id_seance', jour: 'date_seance', titre: 'film', lieu: 'salle', vendu: 'spectateurs', prix: 'prix_billet', mois: '2026-10', lettre: 'S',
  titres: [['Les Marées', 9], ['Orbite', 12], ['Le Phare', 8], ['Minuit à Nanterre', 10], ['Sable', 11]], lieux: [['Salle A', 110], ['Salle B', 150], ['Salle C', 80]],
  description: 'Données créées pour le site : 93 lignes, avec les colonnes et les sortes d’anomalies de CineData_seances.csv.',
})
export const concerts = medaillon({
  prefixe: 'concerts', id: 'id_concert', jour: 'date_concert', titre: 'artiste', lieu: 'lieu', vendu: 'billets', prix: 'prix_place', mois: '2026-05', lettre: 'C',
  titres: [['Nour Quartet', 25], ['Les Ondes', 32], ['Kilo Octet', 18], ['Alma', 40]], lieux: [['Zénith', 400], ['Cave', 90], ['Théâtre', 250]],
  description: 'Données créées pour le site : 93 concerts, avec les mêmes sortes d’anomalies.',
})
