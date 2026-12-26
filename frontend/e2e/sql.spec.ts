import { ecrire, expect, test } from './outils.ts'

const solution = `SELECT m.title, COUNT(*) AS n, AVG(r.rating)
FROM rating r JOIN movie m USING (movieId)
GROUP BY m.movieId, m.title HAVING COUNT(*) >= 1000 ORDER BY n DESC LIMIT 20`

test('écrire un code, voir la correction, recharger la page', async ({ page }) => {
  await page.goto('/#/td/tdm/tp1-sql')
  await page.getByRole('link', { name: /Filtrer les groupes, trier, limiter/ }).click()
  await page.getByRole('button', { name: /^Écrire/ }).click()
  await expect(page.getByRole('button', { name: 'Voir la correction' })).toBeDisabled()

  await ecrire(page, 'SELECT title, COUNT(*) FROM movie JOIN rating USING (movieId) WHERE COUNT(*) >= 1000')
  await page.getByRole('button', { name: 'Exécuter' }).click()
  await expect(page.locator('.verdict').first()).toContainText('HAVING')
  await expect(page.getByText('WHERE agit avant le regroupement')).toBeVisible()

  await ecrire(page, solution)
  await page.getByRole('button', { name: 'Exécuter' }).click()
  await expect(page.locator('.verdict.juste')).toContainText('Résultat exact')
  await expect(page.getByText('Niveau 5 réussi.')).toBeVisible()

  await page.reload()
  await expect(page.getByText('Niveau 5 réussi.')).toBeVisible()
  await expect(page.locator('.cm-content')).toContainText('USING (movieId)')
  await page.goto('/#/td/tdm/tp1-sql')
  await expect(page.getByRole('link', { name: /Filtrer les groupes.*écrit/ })).toBeVisible()
})

test('les niveaux 1 à 4 se terminent', async ({ page }) => {
  await page.goto('/#/atelier/sql-distinct/1')
  while (await page.getByRole('button', { name: 'Suivant', exact: true }).isEnabled()) await page.getByRole('button', { name: 'Suivant', exact: true }).click()
  await page.getByRole('link', { name: /Niveau suivant : Prédire/ }).click()
  await page.getByRole('radio', { name: '2', exact: true }).check()
  await page.getByRole('button', { name: 'Valider ma prédiction' }).click()
  await page.getByRole('link', { name: /Niveau suivant : Ordonner/ }).click()
  const lignes = page.locator('.ordonner code')
  // Sans cette attente, une page pas encore affichée donne une liste vide, et le tri ne fait rien.
  await expect(lignes).toHaveCount(3)
  for (const [i, debut] of ['SELECT', 'FROM', 'WHERE'].entries()) {
    let p = (await lignes.allTextContents()).findIndex((t) => t.startsWith(debut))
    for (; p > i; p--) await page.getByRole('button', { name: `Monter la ligne ${p + 1}` }).click()
  }
  await expect(lignes).toHaveText([/^SELECT/, /^FROM/, /^WHERE/])
  await page.getByRole('button', { name: 'Vérifier l’ordre' }).click()
  await page.getByRole('link', { name: /Niveau suivant : Compléter/ }).click()
  for (const passe of [['distinct', 'where'], ['COUNT(DISTINCT movieId)', 'rating = 5'], ['SELECT COUNT(DISTINCT movieId) AS nb_films', 'WHERE rating = 5']]) {
    for (const [i, mot] of passe.entries()) await page.getByLabel(`Trou ${i + 1}`).fill(mot)
    await page.getByRole('button', { name: 'Vérifier' }).click()
    await page.getByRole('button', { name: /Passage suivant|Terminer ce niveau/ }).click()
  }
  await expect(page.getByText('Niveau 4 réussi.')).toBeVisible()
})

test('un indice empêche la réussite sans aide', async ({ page }) => {
  await page.goto('/#/atelier/sql-distinct/5')
  await page.getByRole('button', { name: /Voir l’indice 1/ }).click()
  await ecrire(page, 'SELECT COUNT(DISTINCT movieId) FROM rating WHERE rating = 5')
  await page.getByRole('button', { name: 'Exécuter' }).click()
  await expect(page.getByText('Niveau 5 réussi avec aide.')).toBeVisible()
})

test('le mode papier cache la solution jusqu’à la fin', async ({ page }) => {
  await page.goto('/#/atelier/sql-jointure/5')
  await page.getByRole('checkbox', { name: /Mode papier/ }).check()
  await page.getByLabel('Ta copie').fill('SELECT title, userId, rating FROM movie JOIN rating USING (movieId)')
  await expect(page.getByRole('button', { name: 'Exécuter' })).toHaveCount(0)
  await page.getByRole('button', { name: 'J’ai fini : comparer' }).click()
  await expect(page.getByText('Résultat exact')).toBeVisible()
  await expect(page.getByText('Une solution possible')).toBeVisible()
})

test('une requête sans fin est arrêtée sans bloquer la page', async ({ page }) => {
  await page.goto('/#/td/tdm/tp1-sql/Q2')
  await ecrire(page, 'WITH RECURSIVE t(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM t) SELECT COUNT(*) FROM t')
  await page.getByRole('button', { name: 'Exécuter' }).click()
  await page.waitForTimeout(600)
  await page.getByRole('button', { name: 'Arrêter' }).click()
  await expect(page.getByText('Exécution arrêtée.')).toBeVisible()
  await ecrire(page, 'SELECT COUNT(*) FROM movie')
  await page.getByRole('button', { name: 'Exécuter' }).click()
  await expect(page.getByText('Résultat exact')).toBeVisible()
})
