import type { Page } from '@playwright/test'
import { expect, test } from './outils.ts'

/** Remplace la synthèse vocale et compte les notes : un serveur de test n'a ni voix ni haut-parleur. */
const espionner = (page: Page) => page.addInitScript(() => {
  const w = window as unknown as { dits: { texte: string; voix?: string }[]; notes: number }
  w.dits = []
  w.notes = 0
  const voix = [{ name: 'Microsoft Paul', lang: 'fr-FR' }, { name: 'Microsoft Julie', lang: 'fr-FR' }]
  class Phrase { voice?: { name: string }; onend?: () => void; constructor(public text: string) {} }
  Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: Phrase })
  Object.defineProperty(window, 'speechSynthesis', { value: { getVoices: () => voix, cancel() {}, speak: (u: Phrase) => void w.dits.push({ texte: u.text, voix: u.voice?.name }) } })
  const start = OscillatorNode.prototype.start
  OscillatorNode.prototype.start = function (...a) { w.notes++; return start.apply(this, a) }
})
const dits = (page: Page) => page.evaluate(() => (window as unknown as { dits: { texte: string; voix?: string }[] }).dits)
const notes = (page: Page) => page.evaluate(() => (window as unknown as { notes: number }).notes)
const repondre = async (page: Page) => {
  await page.goto('/#/quiz/revision')
  await page.getByRole('radio', { name: /FIFO/ }).check()
  await page.getByRole('button', { name: 'Valider' }).click()
  await expect(page.locator('.verdict')).toBeVisible()
}

test('par défaut, le site reste silencieux', async ({ page }) => {
  await espionner(page)
  await repondre(page)
  expect(await notes(page)).toBe(0)
  expect(await dits(page)).toEqual([])
})

test('sons et voix de Lucia : activés, gardés, puis utilisés dans un quiz', async ({ page }) => {
  await espionner(page)
  await page.goto('/#/reglages')
  await page.getByLabel('Sons des quiz et des jeux').check()
  await page.getByLabel('Commenter mes réponses').check()
  await page.getByLabel('Lucia').check()
  await page.reload()
  await expect(page.getByLabel('Lucia')).toBeChecked()
  await repondre(page)
  expect(await notes(page)).toBeGreaterThan(0)
  const d = await dits(page)
  expect(d).toHaveLength(1)
  expect(d[0].voix).toBe('Microsoft Julie')
})

test('un cours se lit à voix haute, puis s’arrête', async ({ page }) => {
  await espionner(page)
  await page.goto('/#/cours/tdm/hadoop/had-s07')
  await page.getByRole('button', { name: 'Écouter avec CJ' }).click()
  expect((await dits(page))[0].voix).toBe('Microsoft Paul')
  await page.getByRole('button', { name: 'Arrêter la lecture' }).click()
  await expect(page.getByRole('button', { name: 'Écouter avec CJ' })).toBeVisible()
})

test('une partie de Défi éclair va jusqu’au score', async ({ page }) => {
  await espionner(page)
  await page.goto('/#/jeu')
  await page.getByLabel('Sons des quiz et des jeux').check()
  await page.getByRole('button', { name: 'Toutes matières' }).click()
  for (let i = 0; i < 10; i++) {
    await page.locator('main .pile .btn').first().click()
    await page.getByRole('button', { name: /Question suivante|Voir le score/ }).click()
  }
  await expect(page.getByRole('heading', { name: /points/ })).toBeVisible()
  expect(await notes(page)).toBeGreaterThan(10)
})
