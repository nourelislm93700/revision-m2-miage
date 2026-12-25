import { test as base, expect, type Page } from '@playwright/test'
import { CoverageReport } from 'monocart-coverage-reports'
import { optionsCouverture } from '../scripts/couverture-e2e.mjs'

const mesurer = !!process.env.COUVERTURE

/** Toute erreur de console fait échouer le test. */
export const test = base.extend<{ console: void }>({
  console: [async ({ page }, use) => {
    const erreurs: string[] = []
    page.on('console', (m) => m.type() === 'error' && erreurs.push(m.text()))
    page.on('pageerror', (e) => erreurs.push(e.message))
    if (mesurer) await page.coverage.startJSCoverage({ resetOnNavigation: false })
    await use()
    if (mesurer) await new CoverageReport(optionsCouverture).add(await page.coverage.stopJSCoverage())
    expect(erreurs).toEqual([])
  }, { auto: true }],
})
export { expect }

export async function ecrire(page: Page, code: string) {
  const e = page.locator('.cm-content').first()
  await e.click()
  await page.keyboard.press('ControlOrMeta+a')
  // Collage plutôt que frappe : l'éditeur ferme seul les parenthèses.
  await e.evaluate((el, texte) => {
    const d = new DataTransfer()
    d.setData('text/plain', texte)
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }))
  }, code)
}
