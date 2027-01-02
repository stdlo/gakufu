// What a test begins with “New”, or has as if it had: a score with no notes, a
// song, and a list with its scores in it.

import { newScore, scoreToFile, type Instrument } from '@gakufu/core'
import type { Page } from 'playwright'

// Presses a button as the bars that are there are pressed: a mouse would bring its
// own in a finger's place.
async function press(page: Page, name: string): Promise<void> {
  const button = page.getByRole('button', { name, exact: true })
  const pointer = await page.locator('html').getAttribute('data-pointer')
  await (pointer === 'touch' ? button.tap() : button.click())
}

export async function begin(
  page: Page,
  what: 'Piano' | 'Recorder' | 'Guitar' | 'Song' | 'List',
): Promise<void> {
  await press(page, 'New')
  await press(page, what)
}

// Opens a score with no notes in it, as “New” makes one, with its name and as many
// measures as the test has use for.
export async function openEmptyScore(
  page: Page,
  title: string,
  has: { instrument?: Instrument; measures?: number; fifths?: number } = {},
): Promise<void> {
  const { instrument = 'piano', measures = 2, fifths = 0 } = has
  const score = newScore({
    id: crypto.randomUUID(),
    title,
    instrument,
    key: { fifths, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures,
  })
  await page.locator('.library > input[type=file]').setInputFiles({
    name: 'empty.gakufu',
    mimeType: 'application/json',
    buffer: Buffer.from(scoreToFile(score)),
  })
  await page.locator('.systems svg').first().waitFor()
}

// Adds scores to the list whose page is open.
export async function addToList(
  page: Page,
  ...titles: string[]
): Promise<void> {
  await press(page, 'Add')
  for (const title of titles) {
    await press(page, `Add ${title}`)
    await page
      .getByRole('button', { name: `Move ${title}`, exact: true })
      .waitFor()
  }
  await press(page, 'Close')
}

// Makes a list of scores, from the library, and stays at the list's page.
export async function makeList(
  page: Page,
  name: string,
  ...titles: string[]
): Promise<void> {
  await begin(page, 'List')
  await page.getByLabel('Name', { exact: true }).fill(name)
  await page.getByLabel('Name', { exact: true }).press('Enter')
  if (titles.length > 0) await addToList(page, ...titles)
}
