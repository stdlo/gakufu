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
    .locator('.editor:not(.opening) .list-steps')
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
  await press(button(page, 'New'), by)
  await page.locator('#new-score').getByText('List', { exact: true }).click()
  await page.getByLabel('Name', { exact: true }).fill(LIST)
  await press(button(page, 'Make a list'), by)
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

test('on the narrowest phone the way back to a list is its arrow alone, still named to a screen reader, and a wider one shows the name', async () => {
  const { page, errors } = await openList('touch')
  const name = wayBack(page).getByText(LIST)
  for (const title of PIECES) {
    await openPiece(page, title, 'touch')
    await page.setViewportSize({ width: 320, height: 568 })
    await name.waitFor({ state: 'hidden' })
    await page.setViewportSize({ width: 390, height: 844 })
    await name.waitFor()
    await page.setViewportSize({ width: 320, height: 568 })
    const box = await wayBack(page).boundingBox()
    assert.ok(box && box.width >= 44 && box.height >= 44, title)
    await wayBack(page).tap()
    await isAtList(page)
  }
  assert.deepEqual(errors, [])
})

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

test('`?` opens Help in the library, over a tool, on the page of a list, and over its pages and its song, and Escape closes Help alone', async () => {
  const { page, errors } = await openList('mouse')
  const help = page.getByRole('dialog', { name: 'Help' })
  const opensHelp = async () => {
    await page.keyboard.press('?')
    await help.getByLabel('Search Help').waitFor()
    // Typed in its search it is a letter as any other.
    await page.keyboard.press('?')
    assert.equal(await help.getByLabel('Search Help').inputValue(), '?')
    await page.keyboard.press('Backspace')
    await page.keyboard.press('Escape')
    await help.waitFor({ state: 'hidden' })
  }
  await button(page, 'Move Ode to Joy').focus()
  await opensHelp()
  await isAtList(page)
  for (const title of ['Printed', 'Paper Kites']) {
    await openPiece(page, title, 'mouse')
    await opensHelp()
    await isOpen(page, title)
    await wayBack(page).click()
    await isAtList(page)
  }
  await toLibrary(page)
  await opensHelp()
  await page.getByRole('button', { name: 'Tools' }).click()
  await page.getByRole('group', { name: 'Tools' }).waitFor()
  await opensHelp()
  await page.getByRole('group', { name: 'Tools' }).waitFor()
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
      ...['.bar.top', '.way-back', '.list-steps'],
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

test('on the full screen Pause is in sight while the music plays, and at the end of the list the bars are back', async () => {
  const { page, errors } = await openList('touch')
  await openPiece(page, 'Ode to Joy', 'touch')
  await button(page, 'Play').tap()
  await button(page, 'Full screen').tap()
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

test('the number of a piece in its list opens all of it, with the open piece marked, and a press goes to any other', async () => {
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

// Where a piece is read: how far down a score or a song is, or which page.
function readAt(page: Page): Promise<number | string | null | undefined> {
  return page.evaluate(
    () =>
      document.querySelector('.sheet, .song')?.scrollTop ??
      document.querySelector('.pages > [aria-hidden="false"]')?.ariaLabel,
  )
}

// What is read first of a piece: of a song its first line that no bar is over,
// since the bars that are there as it opens go as it is turned.
async function readFrom(page: Page): ReturnType<typeof readAt> {
  const line = await page.evaluate(() => {
    const under = [...document.querySelectorAll('.bar.top, .song-head')]
      .filter((bar) => bar.checkVisibility({ visibilityProperty: true }))
      .map((bar) => bar.getBoundingClientRect().bottom)
    return [...document.querySelectorAll('.song section > *')].find(
      (line) => line.getBoundingClientRect().bottom > Math.max(...under),
    )?.textContent
  })
  return line ?? readAt(page)
}

const TOP: Record<string, number | string> = {
  Printed: 'Page 1',
  'Ode to Joy': 0,
  'Study in A minor': 0,
  'Paper Kites': 0,
}

// Turns pages with a key until another piece is there, and gives how many turns
// it took. The page is asked where it is: what Playwright was told of it may
// come after the key's answer, and a key too many turns the next piece.
async function turnTo(
  page: Page,
  title: string,
  key: 'PageDown' | 'PageUp',
): Promise<number> {
  const address = () => page.evaluate(() => location.href)
  const from = await address()
  let turns = 0
  for (; (await address()) === from; turns += 1) await page.keyboard.press(key)
  await isOpen(page, title)
  return turns
}

test('a list is read from its start each time it is opened: a turn on opens each piece at its top, and a turn back at its end', async () => {
  const { page, errors } = await openList('mouse')
  // No piece is whole on a screen as low as this.
  await page.setViewportSize({ width: 700, height: 420 })
  await button(page, 'Read').click()
  await isOpen(page, 'Printed')
  for (const reading of ['first', 'second']) {
    assert.equal(await readAt(page), TOP.Printed, reading)
    for (const title of PIECES.slice(1)) {
      assert.ok((await turnTo(page, title, 'PageDown')) > 1, title)
      assert.equal(await readAt(page), TOP[title], `${title}, ${reading}`)
    }
    await page.keyboard.press('PageDown')
    await wayBack(page).click()
    await page.getByRole('link', { name: 'Back to the library' }).click()
    await page.getByRole('link', { name: LIST }).click()
    await isOpen(page, 'Printed')
  }

  await page.keyboard.press('PageDown')
  await wayBack(page).click()
  await button(page, 'Read').click()
  await isOpen(page, 'Printed')
  assert.equal(await readAt(page), TOP.Printed)

  // Each is back at its last screen, from which one turn goes on.
  await wayBack(page).click()
  await openPiece(page, 'Paper Kites', 'mouse')
  while ((await readAt(page)) !== 0) await page.keyboard.press('PageUp')
  let after = 'Paper Kites'
  for (const title of PIECES.slice(0, -1).toReversed()) {
    await turnTo(page, title, 'PageUp')
    assert.notEqual(await readAt(page), TOP[title], title)
    assert.equal(await turnTo(page, after, 'PageDown'), 1, title)
    assert.equal(await readAt(page), TOP[after], after)
    await turnTo(page, title, 'PageUp')
    after = title
  }
  assert.deepEqual(errors, [])
})

test('a piece opens where it was left when it is picked from its list by its name, and by itself from the library', async () => {
  const { page, errors } = await openList('mouse')
  await page.setViewportSize({ width: 700, height: 420 })
  const left = new Map<string, number | string | null | undefined>()
  for (const title of PIECES) {
    await openPiece(page, title, 'mouse')
    while ((await readAt(page)) === TOP[title]) {
      await page.keyboard.press('PageDown')
    }
    left.set(title, await readFrom(page))
    await wayBack(page).click()
  }
  for (const title of PIECES) {
    await openPiece(page, title, 'mouse')
    assert.equal(await readFrom(page), left.get(title), title)
    await wayBack(page).click()
  }
  await page.getByRole('link', { name: 'Back to the library' }).click()
  for (const title of PIECES) {
    await page.getByRole('link', { name: new RegExp(`^${title}`) }).click()
    await page
      .locator('.systems svg, .song section, .pages canvas[data-drawn]')
      .first()
      .waitFor()
    assert.notEqual(await readAt(page), TOP[title], title)
    if (await page.locator('.sheet').count()) {
      // What is selected is there too, so that the page stays.
      const mark = page.locator('.overlay .selected').first()
      await mark.waitFor()
      // In one go, since it is drawn anew as more lines are laid out.
      const y = await page.evaluate(
        () =>
          document.querySelector('.overlay .selected')?.getBoundingClientRect()
            .y,
      )
      assert.ok(y !== undefined && y > 0 && y < 420, title)
    }
    await page.getByRole('link', { name: 'Back to the library' }).click()
  }
  assert.deepEqual(errors, [])
})
