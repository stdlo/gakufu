// A right click with a mouse: the menu of the thing it is on, where it opens,
// and what its lines do.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Page } from 'playwright'
import { openApp, openOptions, openSample, unfoldKeys } from './editorPage.ts'
import { notehead, type Point } from './phonePage.ts'
import { savedScore } from './savedScore.ts'

const ODE = 'Ode to Joy'
// Clear of the music, and of the page.
const BESIDE = { x: 20, y: 400 }

function rightClick(page: Page, { x, y }: Point): Promise<void> {
  return page.mouse.click(x, y, { button: 'right' })
}

// The lines of the open menu, each with its key after it.
function lines(page: Page): Promise<string[]> {
  return page
    .getByRole('menu')
    .locator('[role^=menuitem]')
    .evaluateAll((all) =>
      all.map((line) =>
        [...line.querySelectorAll(':scope > :is(span:not(.menu-picture), kbd)')]
          .map((part) => part.textContent)
          .join(' · '),
      ),
    )
}

// The notes of the first measure, by their letters.
async function letters(page: Page): Promise<string> {
  const { parts } = await savedScore(page, ODE)
  const events = parts[0]?.staves[0]?.measures[0]?.voices[0]?.events ?? []
  return events.map(({ notes }) => notes[0]?.step).join(' ')
}

test('a right click on a note opens its menu at the pointer, with the choices of its circle and their keys, and a line changes that note', async () => {
  const { page, errors } = await openApp()
  await openSample(page, ODE)
  const note = await notehead(page, 2)
  await rightClick(page, note)
  const box = await page.getByRole('menu').boundingBox()
  assert.deepEqual(
    [box?.x, box?.y].map((at) => at && Math.round(at)),
    [Math.round(note.x), Math.round(note.y)],
  )
  assert.deepEqual(await lines(page), [
    'Higher · ↑',
    'Lower · ↓',
    'Shorter',
    'Longer',
    'Flat · -',
    'Sharp · +',
    'Write after · A',
    'Copy · Ctrl+C',
    'Paste · Ctrl+V',
    'Delete · ⌫',
    'More… · Ctrl+K',
  ])
  await page.getByRole('menuitem', { name: 'Higher' }).click()
  await page.getByRole('menu').waitFor({ state: 'detached' })
  assert.deepEqual(await letters(page), 'E E G G')
  assert.deepEqual(errors, [])
})

test('“Speed” holds the speeds, “More…” is the search of every command, and Escape closes a menu with nothing done', async () => {
  const { page, errors } = await openApp()
  await openSample(page, ODE)
  await rightClick(page, BESIDE)
  await page.getByRole('menuitem', { name: 'Speed' }).click()
  await page
    .getByRole('menuitemcheckbox', { name: '100%', checked: true })
    .waitFor()
  await page.getByRole('menuitem', { name: 'Back' }).click()
  await page.getByRole('menuitem', { name: 'Full screen' }).waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('menu').waitFor({ state: 'detached' })
  await rightClick(page, await notehead(page, 2))
  await page.getByRole('menuitem', { name: 'More…' }).click()
  await page.locator('.find-line input').waitFor()
  assert.deepEqual(await letters(page), 'E E F G')
  assert.deepEqual(errors, [])
})

test('a right click beside the notes of a measure is for the measure, and one beside the music for the page', async () => {
  const { page, errors } = await openApp()
  await openSample(page, ODE)
  const note = await notehead(page, 2)
  await rightClick(page, { x: note.x + 22, y: note.y + 30 })
  await page
    .getByRole('menu', { name: 'What to do with the measure' })
    .waitFor()
  await page.keyboard.press('Escape')
  await rightClick(page, BESIDE)
  const menu = page.getByRole('menu', { name: 'What to do with the page' })
  await menu.getByRole('menuitem', { name: 'Piano' }).click()
  await page.locator('.window[data-name="piano"]').waitFor()
  assert.deepEqual(errors, [])
})

test('the finger that is right-clicked on a chord is taken away by itself', async () => {
  const { page, errors } = await openApp()
  await openSample(page, ODE)
  // The first four heads are the right hand's, and then come the chord's.
  const chord = await notehead(page, 4)
  await page.mouse.click(chord.x, chord.y)
  await page.keyboard.press('#')
  for (const finger of ['5', '3', '1']) await page.keyboard.press(finger)
  const fingers = async () => {
    const { parts } = await savedScore(page, ODE)
    const [event] = parts[0]?.staves[1]?.measures[0]?.voices[0]?.events ?? []
    return event?.notes.map((note) => note.finger)
  }
  assert.deepEqual(await fingers(), [5, 3, 1])
  await page
    .locator('.systems text')
    .getByText('3', { exact: true })
    .first()
    .click({ button: 'right', force: true })
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  assert.deepEqual(await fingers(), [5, undefined, 1])
  assert.deepEqual(errors, [])
})

test('with the circle chosen for it in Options a right click on a note opens the circle round the pointer, and a click chooses from it', async () => {
  const { page, errors } = await openApp()
  await openSample(page, ODE)
  await openOptions(page)
  await unfoldKeys(page)
  await page.getByLabel('Right click opens the circle').click()
  await page.keyboard.press('Escape')
  await rightClick(page, await notehead(page, 2))
  await page.locator('.circle-layer[data-place="pointer"]').waitFor()
  await page.locator('.circle [data-way="n"]').click()
  await page.locator('.circle-layer').waitFor({ state: 'detached' })
  assert.deepEqual(await letters(page), 'E E G G')
  assert.deepEqual(errors, [])
})

test('a right click on a row of the library opens the row’s menu at the pointer, whole on the screen, and a press beside it does nothing else', async () => {
  const { page, errors } = await openApp()
  await page.setViewportSize({ width: 1280, height: 420 })
  const row = page.locator('ul.rows > li').filter({ hasText: ODE })
  const box = await row.boundingBox()
  assert.ok(box)
  const at = { x: box.x + 200, y: box.y + 20 }
  await rightClick(page, at)
  const menu = page.getByRole('menu', { name: `More for ${ODE}` })
  const open = await menu.boundingBox()
  assert.ok(open)
  assert.equal(Math.round(open.x), Math.round(at.x))
  assert.ok(open.y >= 0 && open.y + open.height <= 420)
  await page.mouse.click(box.x + 20, box.y + 20)
  await menu.waitFor({ state: 'detached' })
  assert.equal(new URL(page.url()).hash, '')
  assert.deepEqual(errors, [])
})

test('a right click on a window’s title opens the menu that its dots do', async () => {
  const { page, errors } = await openApp()
  await openSample(page, ODE)
  await page.keyboard.press('p')
  const fingering = page.locator('.window[data-name="fingering"]')
  await fingering.locator('header > h2').first().click({ button: 'right' })
  const atPointer = await lines(page)
  await page.keyboard.press('Escape')
  await fingering.getByRole('button', { name: 'Settings' }).click()
  assert.deepEqual(await lines(page), atPointer)
  await page.getByRole('menuitemradio', { name: 'Right' }).click()
  await page.locator('.window[data-at="right"]').waitFor()
  assert.deepEqual(errors, [])
})

test('the browser’s own menu opens in a field alone', async () => {
  const { page, errors } = await openApp()
  await page.evaluate(() => {
    window.addEventListener('contextmenu', (event) => {
      document.title = event.defaultPrevented ? 'kept away' : 'opened'
    })
  })
  const search = page.getByRole('searchbox')
  await search.click({ button: 'right' })
  assert.equal(await page.title(), 'opened')
  await rightClick(page, { x: 10, y: 500 })
  assert.equal(await page.title(), 'kept away')
  assert.deepEqual(errors, [])
})
