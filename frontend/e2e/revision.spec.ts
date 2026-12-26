import { expect, test } from './outils.ts'

test('une question ratée va au carnet, puis en sort', async ({ page }) => {
  await page.goto('/#/quiz/revision')
  await page.getByRole('radio', { name: /FIFO/ }).check()
  await page.getByRole('button', { name: 'Valider' }).click()
  await expect(page.locator('.verdict')).toContainText('Pas encore')
  await page.locator('.nav-outils > summary').click()
  await page.getByRole('link', { name: 'Erreurs' }).click()
  await page.getByRole('link', { name: /Un reducer beaucoup plus lent/ }).click()
  await page.getByRole('radio', { name: /saler la clé/ }).check()
  await page.getByRole('button', { name: 'Valider' }).click()
  await page.getByRole('link', { name: 'Retour au carnet' }).click()
  await expect(page.getByText('Aucune erreur ouverte')).toBeVisible()
  await expect(page.getByText('1 erreur corrigée')).toBeVisible()
})

test('flashcards : une carte sue ne revient pas le jour même', async ({ page }) => {
  await page.goto('/#/cartes')
  await expect(page.getByText('Encore 12 cartes')).toBeVisible()
  await page.getByRole('button', { name: 'Voir la réponse' }).click()
  await page.getByRole('button', { name: 'Je savais' }).click()
  await expect(page.getByText('Encore 11 cartes')).toBeVisible()
})

test('examen blanc : rendre la copie donne une note', async ({ page }) => {
  await page.goto('/#/examen')
  await page.getByLabel(/Matière/).selectOption('tdm')
  await page.getByLabel(/^Questions/).fill('2')
  await page.getByRole('button', { name: 'Commencer' }).click()
  await expect(page.getByRole('timer')).toBeVisible()
  await page.getByRole('button', { name: 'Rendre la copie' }).click()
  await expect(page.getByRole('heading', { name: 'Résultat : 0 sur 5' })).toBeVisible({ timeout: 60_000 })
})

test('exporter, effacer, importer la progression', async ({ page }, info) => {
  await page.goto('/#/cartes')
  await page.getByRole('button', { name: 'Voir la réponse' }).click()
  await page.getByRole('button', { name: 'Je savais' }).click()
  await page.goto('/#/reglages')
  const attente = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Exporter' }).click()
  const f = info.outputPath('p.json')
  await (await attente).saveAs(f)
  await page.getByRole('button', { name: 'Effacer la progression' }).click()
  await page.getByRole('button', { name: 'Effacer', exact: true }).click()
  await expect(page.getByText('Progression effacée.')).toBeVisible()
  await page.locator('input[type=file]').setInputFiles(f)
  await expect(page.getByText('Progression importée.')).toBeVisible()
  await page.goto('/#/cartes')
  await expect(page.getByText(/Encore 1[12] cartes/)).toBeVisible()
})

test('une réussite affichée est déjà enregistrée, même si IndexedDB ne répond pas', async ({ page }) => {
  // IndexedDB accepte la lecture mais n'écrit jamais : c'est le cas d'un rechargement immédiat.
  await page.addInitScript(() => {
    IDBObjectStore.prototype.put = () => { throw new DOMException('écriture trop tardive', 'AbortError') }
  })
  await page.goto('/#/atelier/snow-merge/2')
  await page.getByRole('radio').first().check()
  const valider = page.getByRole('button', { name: 'Valider ma prédiction' })
  const n = await page.getByRole('radio').count()
  for (let i = 0; i < n && !(await page.getByText('Exact.').isVisible()); i++) {
    await page.getByRole('radio').nth(i).check()
    await valider.click()
  }
  await expect(page.getByText('Exact.')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: /^Prédire, réussi/ })).toBeVisible()
})
