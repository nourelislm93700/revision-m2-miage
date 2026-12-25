import { ecrire, expect, test } from './outils.ts'

test.setTimeout(120_000)

test('Deep Learning : scikit-learn s’exécute dans la page et explique une erreur', async ({ page }) => {
  await page.goto('/#/matiere/dl')
  await page.getByRole('link', { name: /^TP1 Régression/ }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('TP1 Régression')

  await page.goto('/#/atelier/reg-residus/5')
  const debut = 'from sklearn.linear_model import LinearRegression\n\ndef residus(df):\n    '
  await ecrire(page, `${debut}model = LinearRegression().fit(df["surface"], df["prix"])\n    return (df["prix"] - model.predict(df[["surface"]])).round(2)`)
  await page.getByRole('button', { name: 'Exécuter' }).click()
  await expect(page.getByText('avec deux crochets').first()).toBeVisible({ timeout: 90_000 })

  await ecrire(page, `${debut}model = LinearRegression().fit(df[["surface"]], df["prix"])\n    return (df["prix"] - model.predict(df[["surface"]])).round(2)`)
  await page.getByRole('button', { name: 'Exécuter' }).click()
  await expect(page.getByText('Tests réussis : 2 sur 2')).toBeVisible({ timeout: 90_000 })
})

test('Outils simulés : un graphique décrit, vérifié, et annoncé comme simulé', async ({ page }) => {
  await page.goto('/#/atelier/viz-correlation/5')
  await ecrire(page, 'import seaborn as sns\n\ndef carte_correlation(df):\n    corr = df[["Ventes", "Remise", "Quantité"]].corr()\n    sns.heatmap(corr, annot=True, cmap="coolwarm", vmin=-1, vmax=1)')
  await page.getByRole('button', { name: 'Exécuter' }).click()
  await expect(page.getByText('Tests réussis : 2 sur 2')).toBeVisible({ timeout: 90_000 })
  await expect(page.getByText('[Graphique simulé]').first()).toBeVisible()
})
