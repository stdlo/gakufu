// A list of every kind of piece, pages, a piano score, a guitar score, and a
// song, read from one to the next.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Locator, Page } from 'playwright'
import { newContext } from './app.ts'
import { button, keepPages, toLibrary } from './keptBook.ts'
import { printedPdf } from './madeBook.ts'
import { paste } from './songPage.ts'

const TABLET = { width: 820, height: 1180 }
const COMPUTER = { width: 1280, height: 820 }
// In the order of the list.
const PIECES = ['Printed', 'Ode to Joy', 'Study in A minor', 'Paper Kites']
const LIST = 'Tuesday lesson'

type Pointer = 'touch' | 'mouse'

const press = (target: Locator, by: Pointer) =>
  by === 'touch' ? target.tap() : target.click()

// Resolves once this piece of the list is there, and what it shows is drawn.
async function isOpen(page: Page, title: string): Promise<void> {
  const number = `${PIECES.indexOf(title) + 1} of ${PIECES.length}`
  await page
    .locator('.editor:not(.opening) .list-bar')
    .getByText(number)
    .waitFor()
  await page
    .locator('.systems svg, .song section, .pages canvas[data-drawn]')
    .first()
    .waitFor()
}

// Opens the app with the list in its library, on a tablet for a finger and on a
// computer for the mouse, and goes to the list's own page from there.
async function openList(
  by: Pointer,
): Promise<{ page: Page; errors: string[] }> {
  const context = await newContext({
    viewport: by === 'touch' ? TABLET : COMPUTER,
    // The files are chosen with a finger on both.
    hasTouch: true,
    isMobile: by === 'touch',
  })
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await toLibrary(page)
  await keepPages(page, printedPdf(4))
  await toLibrary(page)
  await paste(page)
  await toLibrary(page)
  await press(button(page, 'New list'), by)
  await page.getByLabel('Name of a new list').fill(LIST)
  await press(button(page, 'Make'), by)
  for (const title of PIECES) {
    await press(button(page, `Add ${title}`), by)
    await button(page, `Move ${title}`).waitFor()
  }
  return { page, errors }
}

async function openPiece(
  page: Page,
  title: string,
  by: Pointer,
): Promise<void> {
  await press(page.getByRole('link', { name: title }), by)
  await isOpen(page, title)
}

test('the title at the foot of a list opens all of it, with the open piece marked, and a press goes to any other', async () => {
  const { page, errors } = await openList('touch')
  await openPiece(page, 'Printed', 'touch')
  const opener = page.locator('.pieces-opener')
  const pieces = page.getByRole('dialog', { name: LIST })
  await opener.tap()
  assert.deepEqual(
    await pieces.getByRole('listitem').allTextContents(),
    PIECES.map((title, index) => `${index + 1}${title}`),
  )
  assert.equal(await pieces.locator('[aria-current]').textContent(), '1Printed')
  await pieces.getByRole('button', { name: 'Paper Kites' }).tap()
  await isOpen(page, 'Paper Kites')
  assert.equal(await pieces.isVisible(), false)
  // It took the place of the one before, so that Back still leaves the list.
  await page.goBack()
  await button(page, 'Move Ode to Joy').waitFor()
  assert.deepEqual(errors, [])
})
