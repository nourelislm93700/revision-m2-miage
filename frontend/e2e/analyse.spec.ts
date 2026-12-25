import type { Page } from '@playwright/test'
import { ecrire, expect, test } from './outils.ts'

const essayer = async (page: Page, code: string) => {
  await ecrire(page, code)
  await page.getByRole('button', { name: 'Exécuter' }).click()
}

const fusion = `merge into orders_curated as t using (
  select * from orders_stream where METADATA$ACTION = 'INSERT') as s on s.order_id = t.order_id
when not matched then insert (order_id, customer_id, product_id, order_date, quantity, channel, status)
  values (s.order_id, s.customer_id, s.product_id, s.order_date, s.quantity, s.channel, s.status)
when matched then update set t.status = s.status, t.channel = s.channel`

test('Snowflake : un MERGE écrit autrement est accepté, puis gardé', async ({ page }) => {
  await page.goto('/#/matiere/analyse')
  await page.getByRole('link', { name: /^TP Snowflake/ }).click()
  await expect(page.getByText(/Simulation : ton code tourne dans SQLite/).first()).toBeVisible()
  await page.goto('/#/atelier/snow-merge/5')
  await expect(page.getByText(/orders_stream\(/)).toBeVisible()
  await essayer(page, fusion.replace("where METADATA$ACTION = 'INSERT'", ''))
  await expect(page.locator('.verdict').first()).toContainText('Dédoublonne')
  await essayer(page, fusion)
  await expect(page.locator('.verdict.juste')).toContainText('Résultat exact')
  await page.reload()
  await expect(page.getByText('Niveau 5 réussi.')).toBeVisible()
})

test('Snowflake : une Task oubliée à l’arrêt n’est pas acceptée', async ({ page }) => {
  await page.goto('/#/atelier/snow-task/5')
  await essayer(page, `CREATE TASK t_orders WAREHOUSE = MIAGE_WH WHEN SYSTEM$STREAM_HAS_DATA('orders_stream') AS
    INSERT INTO orders_curated SELECT order_id, customer_id, product_id, order_date, quantity, channel, status
    FROM orders_stream WHERE METADATA$ACTION = 'INSERT' AND METADATA$ISUPDATE = 'FALSE'`)
  await expect(page.locator('.verdict').first()).toContainText('une étape manque')
})

test('Databricks : CAST s’arrête sur une date invalide', async ({ page }) => {
  await page.goto('/#/atelier/cine-silver/5')
  await essayer(page, 'SELECT CAST(date_seance AS DATE) FROM cinedata_bronze')
  await expect(page.locator('.verdict').first()).toContainText('TRY_CAST renverrait NULL')
})
