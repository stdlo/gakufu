// Opening the app with a book kept as its own pages, and finding what it shows.

import type { Locator, Page } from 'playwright'
import { address, newContext } from './app.ts'
import type { ChosenFile } from './madeBook.ts'

export const UPRIGHT = { width: 820, height: 1180 }
export const ON_ITS_SIDE = { width: 1180, height: 820 }
export const PHONE = { width: 390, height: 844 }
export const NARROW_PHONE = { width: 320, height: 568 }

type Opened = { page: Page; errors: string[] }

export async function openApp(viewport = UPRIGHT): Promise<Opened> {
  const context = await newContext({ viewport, hasTouch: true, isMobile: true })
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(address)
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  return { page, errors }
}

export function button(page: Page, name: string): Locator {
  return page.getByRole('button', { name, exact: true })
}

export async function chooseFiles(
  page: Page,
  files: ChosenFile | ChosenFile[],
): Promise<void> {
  await button(page, 'Import').tap()
  await button(page, 'Import PDF').tap()
  await page.getByLabel('PDF or photos').setInputFiles(files)
  await button(page, 'Keep as pages').tap()
}

// What of the pages is in sight.
export function inSight(page: Page): Locator {
  return page.locator('.pages > .screen:not([aria-hidden="true"])')
}

// Resolves once the screen in sight is of these pages, and is drawn.
export async function shows(page: Page, pages: string): Promise<void> {
  const screen = page.getByRole('img', { name: pages, exact: true })
  await screen.locator('canvas[data-drawn]').first().waitFor()
  await page.waitForFunction(
    (count) =>
      document.querySelectorAll(
        '.pages > .screen:not([aria-hidden="true"]) canvas[data-drawn]',
      ).length === count,
    await screen.locator('canvas').count(),
  )
}

// Keeps files as a score that is pages, which opens.
export async function keepPages(
  page: Page,
  files: ChosenFile | ChosenFile[],
  title?: string,
): Promise<void> {
  await chooseFiles(page, files)
  await button(page, 'Keep').waitFor()
  if (title) await page.getByLabel('Title').fill(title)
  await button(page, 'Keep').tap()
  await inSight(page).locator('canvas[data-drawn]').first().waitFor()
}

export async function toLibrary(page: Page): Promise<void> {
  await page.goto(address)
  await button(page, 'Import').waitFor()
}

export async function openRow(
  page: Page,
  title: string | RegExp,
): Promise<void> {
  await toLibrary(page)
  await page.getByRole('link', { name: title }).first().tap()
}

// Brings the bars back and opens the score's own menu.
export async function openMenu(page: Page): Promise<Locator> {
  if (await page.locator('.editor[data-reading]').count()) {
    await page.keyboard.press('Escape')
  }
  await button(page, 'This score').tap()
  const menu = page.locator('#this-score')
  await menu.waitFor()
  return menu
}

// How many records each store has that a book is kept in, but for those that say
// that a line was erased.
export function stored(page: Page): Promise<Record<string, number>> {
  return page.evaluate(async () => {
    const names = ['books', 'bookBytes', 'marks', 'pieces']
    const database = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open('gakufu')
      request.onsuccess = () => resolve(request.result)
    })
    const transaction = database.transaction(names)
    const counts = await Promise.all(
      names.map(
        (name) =>
          new Promise<[string, number]>((resolve) => {
            const request = transaction.objectStore(name).getAll()
            request.onsuccess = () => {
              const kept = request.result.filter((one) => !('erased' in one))
              resolve([name, kept.length])
            }
          }),
      ),
    )
    database.close()
    return Object.fromEntries(counts)
  })
}

export async function until(isSo: () => Promise<boolean>): Promise<void> {
  while (!(await isSo())) await new Promise((next) => setTimeout(next, 50))
}
