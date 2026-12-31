// A list of every kind of piece, pages, a piano score, a guitar score, and a
// song, read by touch, by mouse, and by key: its bars, and the ways out of it.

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

const wayBack = (page: Page) =>
  page.getByRole('link', { name: `Back to the list, ${LIST}` })

const fullScreen = (page: Page) => page.locator('.editor[data-full-screen]')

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

const isAtList = (page: Page) => button(page, 'Move Ode to Joy').waitFor()

for (const by of ['touch', 'mouse'] as const) {
  test(`by ${by} one press on the way back leaves each kind of piece for its list, with the bars there and without`, async () => {
    const { page, errors } = await openList(by)
    for (const title of PIECES) {
      await openPiece(page, title, by)
      await press(wayBack(page), by)
      await isAtList(page)

      await openPiece(page, title, by)
      await press(button(page, 'Full screen'), by)
      await fullScreen(page).waitFor()
      await press(wayBack(page), by)
      await isAtList(page)
    }
    assert.deepEqual(errors, [])
  })
}

test('by key Escape leaves each kind of piece for its list, after the full screen where that is on', async () => {
  const { page, errors } = await openList('mouse')
  for (const title of PIECES) {
    await openPiece(page, title, 'mouse')
    await page.keyboard.press('Escape')
    await isAtList(page)

    await openPiece(page, title, 'mouse')
    await page.keyboard.press('r')
    await fullScreen(page).waitFor()
    await page.keyboard.press('Escape')
    await fullScreen(page).waitFor({ state: 'detached' })
    await isOpen(page, title)
    await page.keyboard.press('Escape')
    await isAtList(page)
  }
  assert.deepEqual(errors, [])
})

test('Escape ends what is being changed and leaves the piece open, in a list and out of one', async () => {
  const { page, errors } = await openList('mouse')
  await openPiece(page, 'Ode to Joy', 'mouse')
  const inList = page.url()
  await page.keyboard.press('e')
  for (let press = 0; press < 4; press += 1) await page.keyboard.press('Escape')
  assert.equal(page.url(), inList)
  // Full screen ends it too.
  await page.keyboard.press('e')
  await button(page, 'Full screen').click()
  await fullScreen(page).waitFor()

  await toLibrary(page)
  await page.getByRole('link', { name: /^Printed/ }).click()
  await button(page, 'Write').waitFor()
  const alone = page.url()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  assert.equal(page.url(), alone)
  assert.deepEqual(errors, [])
})

test('Back in the browser leaves a piece for where it was opened from, and never returns to one that was left', async () => {
  const { page, errors } = await openList('mouse')
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('link', { name: LIST }).click()
  await isOpen(page, 'Printed')
  await button(page, 'Next score').click()
  await isOpen(page, 'Ode to Joy')
  await page.goBack()
  await button(page, 'Import').waitFor()

  await page.getByRole('link', { name: LIST }).click()
  await isOpen(page, 'Printed')
  await wayBack(page).click()
  await isAtList(page)
  await page.goBack()
  await button(page, 'Import').waitFor()
  assert.deepEqual(errors, [])
})

// Where the bars, what is on them, and what is read stand, by name.
function places(page: Page): Promise<Record<string, number[]>> {
  return page.evaluate(() => {
    const parts = [
      ...['.bar.top', '.way-back', '.full-screen', '.list-bar'],
      ...['.systems svg', '.song section', '.pages canvas'],
    ]
    return Object.fromEntries(
      parts.flatMap((part) => {
        const box = document.querySelector(part)?.getBoundingClientRect()
        return box ? [[part, [box.x, box.y, box.width, box.height]]] : []
      }),
    )
  })
}

for (const by of ['touch', 'mouse'] as const) {
  test(`by ${by} each kind of piece of a list opens with its bars, and nothing moves as they go and come back`, async () => {
    const { page, errors } = await openList(by)
    for (const title of PIECES) {
      await openPiece(page, title, by)
      assert.ok(await button(page, 'Options').isVisible(), title)
      const before = await places(page)
      await press(button(page, 'Full screen'), by)
      await button(page, 'Options').waitFor({ state: 'hidden' })
      assert.deepEqual(await places(page), before, title)
      await press(button(page, 'Show the bars'), by)
      await button(page, 'Options').waitFor()
      assert.deepEqual(await places(page), before, title)
      await press(wayBack(page), by)
      await isAtList(page)
    }
    assert.deepEqual(errors, [])
  })
}

test('the bars go as a page is turned and stay away from piece to piece, until the list is opened again', async () => {
  const { page, errors } = await openList('touch')
  await openPiece(page, 'Printed', 'touch')
  await page.touchscreen.tap(TABLET.width * 0.9, TABLET.height / 2)
  await fullScreen(page).waitFor()
  for (const title of PIECES.slice(1)) {
    await button(page, 'Next score').tap()
    await isOpen(page, title)
    assert.equal(await fullScreen(page).count(), 1, title)
  }
  await wayBack(page).tap()
  await openPiece(page, 'Ode to Joy', 'touch')
  assert.equal(await fullScreen(page).count(), 0)
  assert.deepEqual(errors, [])
})

test('the bars go as the music plays, with Pause left in sight, and at the end of the list they are back', async () => {
  const { page, errors } = await openList('touch')
  await openPiece(page, 'Ode to Joy', 'touch')
  await button(page, 'Play').tap()
  await fullScreen(page).waitFor()
  await button(page, 'Pause').tap()
  assert.equal(await fullScreen(page).count(), 1)

  await wayBack(page).tap()
  await openPiece(page, 'Paper Kites', 'touch')
  while (!(await page.getByText('The last of the list.').isVisible())) {
    await page.keyboard.press('PageDown')
  }
  assert.equal(await fullScreen(page).count(), 0)
  assert.deepEqual(errors, [])
})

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
  await isAtList(page)
  assert.deepEqual(errors, [])
})
