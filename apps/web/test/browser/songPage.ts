// The app with a song in it, on a computer or a phone, and what a test does with
// one.

import type { Locator, Page } from 'playwright'
import { address, newContext } from './app.ts'

export const PHONE = { width: 390, height: 844 }
export const COMPUTER = { width: 1280, height: 820 }

export const PAPER_KITES = [
  'Paper Kites',
  'Capo 2',
  'Tempo: 96',
  '',
  'F xx3211',
  '',
  '[Intro]',
  'G               Em',
  'e|---0---2---3---|---0---2---3---|---0---2---3---|---0---2---3---|',
  'B|---1---3---5---|---1---3---5---|---1---3---5---|---1---3---5---|',
  '',
  '[Verse 1]',
  'G           Em              F',
  'Paper kites above the lane, tied to a garden chair',
  'F                   G/B      N.C.',
  'Hold the string and count to ten, nobody is there',
  '',
  '[Chorus]',
  'F        G',
  'Higher, higher  x2',
  '',
  '[Verse 2]',
  'G              Em',
  'Autumn has a mended tail',
  '',
  '[Chorus]',
].join('\n')

export async function openApp(
  viewport = COMPUTER,
): Promise<{ page: Page; errors: string[] }> {
  const isPhone = viewport === PHONE
  const context = await newContext({
    viewport,
    hasTouch: isPhone,
    isMobile: isPhone,
  })
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(address)
  await page.getByRole('heading', { name: 'Gakufu' }).waitFor()
  return { page, errors }
}

export const button = (page: Page | Locator, name: string) =>
  page.getByRole('button', { name, exact: true })

// Presses with a finger on a phone, whose tools are at the foot, and else with
// the mouse.
export function press(target: Locator): Promise<void> {
  const isPhone = target.page().viewportSize()?.width === PHONE.width
  return isPhone ? target.tap() : target.click()
}

// Makes a song of a text in “Paste a tab”, which opens it.
export async function paste(page: Page, text = PAPER_KITES): Promise<void> {
  await press(button(page, 'Import'))
  await press(button(page, 'Paste a tab'))
  await page.getByLabel('Tab or chord sheet').fill(text)
  await page.getByLabel('Artist or composer').fill('The Attic')
  await press(button(page, 'Make it'))
  await sheet(page).waitFor()
}

export const sheet = (page: Page) => page.locator('.song > .page')

// The chords over the words and the riffs of the sheet, in their order.
export function chords(page: Page): Promise<string[]> {
  return sheet(page).locator('section .chord').allTextContents()
}

// The chords whose shapes stand at the top of the sheet.
export function shapes(page: Page): Promise<string[]> {
  return page
    .getByRole('list', { name: 'Chord shapes' })
    .locator('strong')
    .allTextContents()
}

export const facts = (page: Page) => sheet(page).locator('.facts').textContent()

// To the library, once it lists what it holds.
export async function toLibrary(page: Page): Promise<void> {
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('listitem').first().waitFor()
}

export const row = (page: Page, title: string) =>
  page.getByRole('link', { name: new RegExp(`^${title}`) })

export async function openRow(page: Page, title: string): Promise<void> {
  await row(page, title).click()
  await sheet(page).waitFor()
}
