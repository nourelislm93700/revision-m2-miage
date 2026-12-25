import { ecrire, expect, test } from './outils.ts'

test.setTimeout(120_000)

test('R : un code juste est accepté, une boucle infinie est arrêtée', async ({ page }) => {
  await page.goto('/#/atelier/r-resumer/5')
  const lancer = async (code: string) => {
    await ecrire(page, code)
    await page.getByRole('button', { name: 'Exécuter' }).click()
  }
  await lancer('moyennes <- function(df) {\n  while (TRUE) {}\n}')
  await expect(page.getByText(/Arrêté après 10 secondes/).first()).toBeVisible({ timeout: 60_000 })
  await lancer('moyennes <- function(df) df |> group_by(Diet) |> summarise(AUD_moy = mean(AUD), BRW_moy = mean(BRW), n = n())')
  await expect(page.getByText('Tests réussis : 2 sur 2')).toBeVisible({ timeout: 60_000 })
})
