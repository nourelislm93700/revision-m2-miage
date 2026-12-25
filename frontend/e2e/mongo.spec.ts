import { ecrire, expect, test } from './outils.ts'

test('MongoDB : une faute est expliquée, puis le code juste est accepté', async ({ page }) => {
  await page.goto('/#/matiere/tdm')
  await page.getByRole('link', { name: /^TP1 MongoDB/ }).click()
  await expect(page.getByText('ce n’est pas un serveur MongoDB').first()).toBeVisible()

  await page.goto('/#/atelier/mongo-group/5')
  const lancer = async (code: string) => {
    await ecrire(page, code)
    await page.getByRole('button', { name: 'Exécuter' }).click()
  }
  const code = (avg: string) => `db.movies.aggregate([{ $group: { _id: "$year", nb: { $sum: 1 }, moyenne: { $avg: "${avg}" }, maximum: { $max: "$imdb.rating" } } }, { $match: { nb: { $gte: 6 } } }, { $sort: { moyenne: -1 } }])`
  await lancer(code('imdb.rating'))
  await expect(page.getByText('il faut un dollar').first()).toBeVisible()
  await lancer('while (true) {}')
  await expect(page.getByText(/Arrêté après 10 secondes/).first()).toBeVisible({ timeout: 20_000 })
  await lancer(code('$imdb.rating'))
  await expect(page.getByText('Tests réussis : 1 sur 1')).toBeVisible()
})
