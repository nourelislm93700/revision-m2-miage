import { writeFileSync } from 'node:fs'
import { ecrire, expect, test } from './outils.ts'

test('écrire un code Spark et corriger une erreur', async ({ page }) => {
  await page.goto('/#/atelier/rdd-wordcount/5')
  await ecrire(page, 'def compter_mots(lignes):\n    return lignes.map(mots).map(lambda m: (m, 1)).reduceByKey(lambda a, b: a + b)')
  await page.getByRole('button', { name: 'Exécuter' }).click()
  await expect(page.getByText('Tests réussis : 0 sur 2')).toBeVisible({ timeout: 60_000 })
  await expect(page.getByText('Il faut flatMap')).toBeVisible()
  await ecrire(page, 'def compter_mots(lignes):\n    return lignes.flatMap(mots).map(lambda m: (m, 1)).reduceByKey(lambda a, b: a + b)')
  await page.getByRole('button', { name: 'Exécuter' }).click()
  await expect(page.getByText('Tests réussis : 2 sur 2')).toBeVisible()
  await expect(page.getByText('Niveau 5 réussi.')).toBeVisible()
})

test('une boucle infinie est arrêtée, puis Python redémarre', async ({ page }) => {
  await page.goto('/#/notebook')
  await ecrire(page, 'while True: pass')
  await page.getByRole('button', { name: 'Exécuter', exact: true }).first().click()
  await page.waitForTimeout(3000)
  await page.getByRole('button', { name: 'Arrêter' }).click()
  await expect(page.getByText(/Exécution arrêtée/)).toBeVisible()
  await ecrire(page, 'sc.parallelize(range(10), 2).sum()')
  await page.getByRole('button', { name: 'Exécuter', exact: true }).first().click()
  await expect(page.locator('pre.code', { hasText: '45' })).toBeVisible({ timeout: 60_000 })
})

test('notebook : import et export .ipynb', async ({ page }, info) => {
  await page.goto('/#/notebook')
  const f = info.outputPath('essai.ipynb')
  writeFileSync(f, JSON.stringify({ nbformat: 4, cells: [{ cell_type: 'markdown', source: ['# Titre <img src=x onerror=alert(1)>'] }, { cell_type: 'code', source: ['x = 6\n', 'x * 7'] }] }))
  await page.locator('input[accept=".ipynb"]').setInputFiles(f)
  await expect(page.getByText('2 cellules')).toBeVisible()
  await expect(page.locator('.md img')).toHaveCount(0)
  await page.getByRole('button', { name: 'Tout exécuter' }).click()
  await expect(page.locator('pre.code', { hasText: '42' })).toBeVisible({ timeout: 60_000 })
  const attente = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exporter .ipynb' }).click()
  expect((await attente).suggestedFilename()).toBe('revision.ipynb')
})

test('cours : lire, vérifier, puis garder la progression après rechargement', async ({ page }) => {
  await page.goto('/#/cours/tdm/spark-rdd/shuffle')
  await expect(page.getByText('1 job, 2 stages, 12 tâches').last()).toBeVisible()
  await page.getByRole('button', { name: '+ sortBy' }).click()
  await expect(page.getByText('1 job, 3 stages, 16 tâches')).toBeVisible()
  await page.getByRole('link', { name: /J’ai compris/ }).click()
  await expect(page.getByRole('link', { name: /Shuffle, stages et tâches\s*, lu/ })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('link', { name: /Shuffle, stages et tâches\s*, lu/ })).toBeVisible()
})

test('question rédigée : la réponse vient après la mienne', async ({ page }) => {
  await page.goto('/#/td/tdm/tp-rdd/Q19')
  await expect(page.getByRole('button', { name: 'Voir la correction' })).toBeDisabled()
  await page.getByLabel('Ta réponse').fill('reduceByKey agrège déjà localement')
  await page.getByRole('button', { name: 'Voir la correction' }).click()
  await page.getByRole('button', { name: 'Oui' }).click()
  await page.goto('/#/td/tdm/tp-rdd')
  await expect(page.getByRole('link', { name: /^Q19.*faite/ })).toBeVisible()
})

test('MapReduce : un combiner faux est repéré', async ({ page }) => {
  await page.goto('/#/atelier/mr-moyenne/5')
  const code = (combiner: string) => `def mapper(ligne):\n    c = ligne.split(",")\n    if c[0] != "id_vente":\n        yield c[4], c[6] + ",1"\n\ndef tout(vs):\n    s, n = 0, 0\n    for v in vs:\n        a, b = v.split(",")\n        s, n = s + float(a), n + int(b)\n    return s, n\n\ndef combiner(cle, valeurs):\n    s, n = tout(valeurs)\n    yield cle, ${combiner}\n\ndef reducer(cle, valeurs):\n    s, n = tout(valeurs)\n    yield cle, f"{s / n:.4f}"`
  await ecrire(page, code('f"{s / n},1"'))
  await page.getByRole('button', { name: 'Exécuter' }).click()
  await expect(page.getByText('Tests réussis : 1 sur 3')).toBeVisible({ timeout: 60_000 })
  await ecrire(page, code('f"{s},{n}"'))
  await page.getByRole('button', { name: 'Exécuter' }).click()
  await expect(page.getByText('Tests réussis : 3 sur 3')).toBeVisible({ timeout: 60_000 })
})
