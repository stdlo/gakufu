// The page where a book of music is cut into its pieces: the cuts it proposes,
// how they are put right with a mouse, a finger, and the keys, and what is
// made of the pieces that are read. The reader itself is stood in for.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromiumOnly } from '@gakufu/test-browser'
import type { BrowserContextOptions, Locator, Page } from 'playwright'
import { address, newContext } from './app.ts'
import {
  BOOK,
  type DrawnLine,
  names,
  photosOf,
  standInForReader,
} from './bookPages.ts'
import { swipe } from './phonePage.ts'
import { storedScore } from './savedScore.ts'

const TABLET = {
  viewport: { width: 820, height: 1180 },
  hasTouch: true,
  isMobile: true,
}
const PHONE = { ...TABLET, viewport: { width: 390, height: 844 } }

// The app with photos of pages chosen and “Read” pressed.
async function readPhotos(
  pages: DrawnLine[][],
  options: BrowserContextOptions = {},
): Promise<{ page: Page; errors: string[] }> {
  const photos = await photosOf(pages)
  const context = await newContext(options)
  const page = await context.newPage()
  await page.addInitScript(standInForReader)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(address)
  await page.getByRole('button', { name: 'Import PDF' }).click()
  await page.getByLabel('PDF or photos').setInputFiles(photos)
  await page.getByRole('button', { name: 'Read', exact: true }).click()
  return { page, errors }
}

async function openBook(options: BrowserContextOptions = {}) {
  const opened = await readPhotos(BOOK, options)
  await opened.page.getByLabel('Name of the book').waitFor()
  return opened
}

function button(page: Page, name: string): Locator {
  return page.getByRole('button', { name, exact: true })
}

// How many of the lines each piece has, counted by the places it can be cut.
function lineCounts(page: Page): Promise<number[]> {
  return page
    .locator('.pieces > li')
    .evaluateAll((pieces) =>
      pieces.map((piece) => piece.querySelectorAll('[data-line]').length + 1),
    )
}

// The middle of what is on the page.
async function middleOf(what: Locator): Promise<{ x: number; y: number }> {
  const box = await what.boundingBox()
  assert.ok(box)
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

test('pages with several pieces open cut before each line that begins one, each ticked and numbered, and one that goes on over the page is whole', async () => {
  const { page, errors } = await openBook()
  assert.deepEqual(await names(page), ['No. 1', 'No. 2', 'No. 3'])
  assert.deepEqual(await lineCounts(page), [2, 3, 1])
  const pieces = page.locator('.pieces > li')
  assert.equal(await pieces.nth(1).locator('.strip').count(), 2)
  assert.equal(
    await page.getByLabel('Name of the book').inputValue(),
    'Studies 1',
  )
  await button(page, 'Read 3').waitFor()
  assert.deepEqual(errors, [])
})

test('a click between two lines cuts there, also between two pages, and “Join” takes a cut away', async () => {
  const { page, errors } = await openBook()
  await page.locator('[data-line="4"]').click()
  assert.deepEqual(await lineCounts(page), [2, 2, 1, 1])
  assert.deepEqual(await names(page), ['No. 1', 'No. 2', 'No. 3', 'No. 4'])
  await page.locator('[data-line="1"]').click()
  assert.deepEqual(await lineCounts(page), [1, 1, 2, 1, 1])
  await button(page, 'Join No. 4 to the one before').click()
  await button(page, 'Join No. 2 to the one before').click()
  assert.deepEqual(await lineCounts(page), [2, 3, 1])
  await button(page, 'Join No. 2 to the one before').click()
  assert.deepEqual(await lineCounts(page), [5, 1])
  assert.deepEqual(errors, [])
})

test('a cut is dragged by its handle to a gap over it or under it, and no further than the next cut', async () => {
  const { page, errors } = await openBook()
  const handle = button(page, 'Move the start of No. 2')
  const drag = async (y: (from: number) => Promise<number>) => {
    await handle.scrollIntoViewIfNeeded()
    const from = await middleOf(handle)
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(from.x, await y(from.y), { steps: 8 })
    await page.mouse.up()
  }
  await drag(
    async () => (await middleOf(page.locator('[data-line="1"]'))).y - 4,
  )
  assert.deepEqual(await lineCounts(page), [1, 4, 1])
  await drag(
    async () => (await middleOf(page.locator('[data-line="2"]'))).y + 4,
  )
  assert.deepEqual(await lineCounts(page), [2, 3, 1])
  await drag(async (from) => from - 2000)
  assert.deepEqual(await lineCounts(page), [1, 4, 1])
  assert.deepEqual(errors, [])
})

test('with the keys a cut is made, moved, and taken away, and the keyboard stays on it', async () => {
  const { page, errors } = await openBook()
  const focused = () =>
    page.evaluate(() => document.activeElement?.getAttribute('aria-label'))
  await page.locator('[data-line="3"]').focus()
  await page.keyboard.press('Enter')
  assert.deepEqual(await lineCounts(page), [2, 1, 2, 1])
  assert.equal(await focused(), 'Move the start of No. 3')
  await page.keyboard.press('ArrowDown')
  // Over the end of the page.
  assert.deepEqual(await lineCounts(page), [2, 2, 1, 1])
  assert.equal(await focused(), 'Move the start of No. 3')
  await page.keyboard.press('ArrowUp')
  assert.deepEqual(await lineCounts(page), [2, 1, 2, 1])
  await button(page, 'Join No. 3 to the one before').focus()
  await page.keyboard.press('Enter')
  assert.deepEqual(await lineCounts(page), [2, 3, 1])
  assert.equal(
    await page.evaluate(() =>
      document.activeElement?.getAttribute('data-line'),
    ),
    '3',
  )
  assert.deepEqual(errors, [])
})

test(
  'on a tablet a finger cuts, joins, and drags a cut, and the places to cut are in sight and as high as a finger',
  chromiumOnly('it draws a finger over the screen with Chromium’s protocol'),
  async () => {
    const { page, errors } = await openBook(TABLET)
    const gap = page.locator('[data-line="1"]')
    assert.equal(
      await gap
        .locator('span')
        .evaluate((word) => getComputedStyle(word).visibility),
      'visible',
    )
    assert.equal((await gap.boundingBox())?.height, 44)
    await gap.tap()
    assert.deepEqual(await lineCounts(page), [1, 1, 3, 1])
    await button(page, 'Join No. 2 to the one before').tap()
    assert.deepEqual(await lineCounts(page), [2, 3, 1])
    const from = await middleOf(button(page, 'Move the start of No. 2'))
    const to = await middleOf(page.locator('[data-line="3"]'))
    await swipe(page, { from, to: { x: from.x, y: to.y + 4 } })
    assert.deepEqual(await lineCounts(page), [3, 2, 1])
    assert.deepEqual(errors, [])
  },
)

test('on a phone the pieces are shown and ticked, and nothing goes past the side of the page', async () => {
  const { page, errors } = await openBook(PHONE)
  await page.getByRole('checkbox', { name: 'Read No. 2' }).tap()
  await button(page, 'Read 2').waitFor()
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
    0,
  )
  assert.deepEqual(errors, [])
})

test('the numbers count on from one that is typed', async () => {
  const { page, errors } = await openBook()
  await page.getByLabel('Number or name').nth(1).fill('12')
  await page.keyboard.press('Enter')
  assert.deepEqual(await names(page), ['No. 1', 'No. 12', 'No. 13'])
  assert.deepEqual(errors, [])
})

// The titles of the scores of the list that is open.
function listed(page: Page): Promise<string[]> {
  return page.locator('.rows .title').allTextContents()
}

test('only the ticked pieces are read, each a score of its own with its part of the pages, in a list named for the book, with the instrument asked once', async () => {
  const { page, errors } = await openBook()
  await page.getByLabel('Name of the book').fill('Evening studies')
  const all = page.getByRole('checkbox', { name: 'All' })
  await all.uncheck()
  assert.ok(await button(page, 'Read 0').isDisabled())
  // The first has two staves on every line, which are a piano’s.
  const instrument = page.getByLabel('Lines of one staff')
  await page.getByRole('checkbox', { name: 'Read No. 1' }).check()
  assert.equal(await instrument.count(), 0)
  await page.getByRole('checkbox', { name: 'Read No. 2' }).check()
  assert.equal(await instrument.inputValue(), 'Piano')
  await instrument.selectOption('Guitar')
  await button(page, 'Read 2').click()

  await button(page, 'Move Evening studies, No. 1').waitFor()
  assert.equal(
    await page.getByLabel('Name', { exact: true }).inputValue(),
    'Evening studies',
  )
  assert.deepEqual(await listed(page), [
    'Evening studies, No. 1',
    'Evening studies, No. 2',
  ])
  const second = await storedScore(page, 'Evening studies, No. 2')
  assert.equal(second.parts[0]?.instrument, 'guitar')
  const asked = await page.evaluate(() => window.standInReader.asked)
  const [heights = []] = asked
  assert.equal(asked.length, 1)
  // The first page is cut between its lines at 340 to 470 and at 600, over
  // the name of the second piece, and the second page over the third.
  assert.deepEqual(
    heights.map((pages) => pages.length),
    [1, 2],
  )
  const [[first = 0] = [], [top = 0, over = 0] = []] = heights
  assert.ok(first > 470 && first < 565, `cut at ${first}`)
  assert.equal(first + top, 1100)
  assert.ok(over > 160 && over < 285, `cut at ${over}`)

  await page.getByRole('link', { name: /Evening studies, No. 2/ }).click()
  await page.locator('.systems svg').first().waitFor()
  assert.deepEqual(errors, [])
})

test('a piece the reader breaks at loses none of the others, and is still ticked to be read again into its place in the list', async () => {
  const { page, errors } = await openBook()
  await page.evaluate(() => {
    window.standInReader.breaksAt = 1
  })
  await button(page, 'Read 3').click()
  await page.getByText('1 piece wasn’t read. It is still ticked.').waitFor()
  await page.getByText('The reader stopped.').waitFor()
  assert.equal(
    await page.getByRole('checkbox', { name: 'Read No. 2' }).isChecked(),
    true,
  )
  assert.equal(
    await page.getByRole('link', { name: 'Open the score' }).count(),
    2,
  )
  // A new reader went on with the piece that was left.
  assert.deepEqual(
    await page.evaluate(() =>
      window.standInReader.asked.map((pieces) => pieces.length),
    ),
    [3, 1],
  )
  await button(page, 'Read 1').click()
  await button(page, 'Move Studies 1, No. 1').waitFor()
  assert.deepEqual(await listed(page), [
    'Studies 1, No. 1',
    'Studies 1, No. 2',
    'Studies 1, No. 3',
  ])
  assert.deepEqual(errors, [])
})

test('a book of many pieces is read ten at a time, all into one list', async () => {
  const six = Array.from({ length: 6 }, (_, index) => ({
    top: 100 + index * 160,
    name: 'No.',
    isLast: true,
  }))
  const { page, errors } = await readPhotos([six, six])
  await button(page, 'Read 12').click()
  await button(page, 'Move Studies 1, No. 12').waitFor()
  assert.equal((await listed(page)).length, 12)
  assert.deepEqual(
    await page.evaluate(() =>
      window.standInReader.asked.map((pieces) => pieces.length),
    ),
    [10, 2],
  )
  assert.deepEqual(errors, [])
})

test('“Cancel” keeps the pieces that were read, and leaves the rest ticked', async () => {
  const { page, errors } = await openBook()
  await page.evaluate(() => {
    window.standInReader.waits = true
  })
  await button(page, 'Read 3').click()
  await page.getByText('Reading 1 of 3: No. 1…').waitFor()
  await page.evaluate(() => window.dispatchEvent(new Event('next')))
  await page.getByText('Reading 2 of 3: No. 2…').waitFor()
  await page.locator('.pieces p').getByText('Read').waitFor()
  await button(page, 'Cancel').click()
  await button(page, 'Read 2').waitFor()
  await page.getByRole('link', { name: 'Open the score' }).waitFor()
  await storedScore(page, 'Studies 1, No. 1')
  assert.deepEqual(errors, [])
})

test('the cuts are as they were left when the page is gone back to', async () => {
  const { page, errors } = await openBook()
  await button(page, 'Join No. 2 to the one before').click()
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('heading', { name: 'Gakufu' }).waitFor()
  await page.goBack()
  await page.getByLabel('Name of the book').waitFor()
  assert.deepEqual(await lineCounts(page), [5, 1])
  // The book itself is gone once the page is loaded again.
  await page.reload()
  await page.getByRole('heading', { name: 'Gakufu' }).waitFor()
  assert.deepEqual(errors, [])
})

const ONE_PIECE: DrawnLine[][] = [
  [{ top: 120, name: 'Air' }, { top: 320 }, { top: 520, isLast: true }],
]

test('pages with one piece are read with no more presses, as a score named for the file', async () => {
  const { page, errors } = await readPhotos(ONE_PIECE)
  await page.locator('.systems svg').first().waitFor()
  const score = await storedScore(page, 'Studies 1')
  assert.equal(score.parts[0]?.instrument, 'recorder')
  assert.deepEqual(errors, [])
})

test('pages taken for one piece can be cut while they are being read, and one piece read of them is opened', async () => {
  const photos = await photosOf(ONE_PIECE)
  const context = await newContext()
  const page = await context.newPage()
  await page.addInitScript(standInForReader)
  await page.goto(address)
  await page.evaluate(() => {
    window.standInReader.waits = true
  })
  await page.getByRole('button', { name: 'Import PDF' }).click()
  await page.getByLabel('PDF or photos').setInputFiles(photos)
  await button(page, 'Read').click()
  await button(page, 'Cut into pieces').click()
  await page.locator('[data-line="2"]').click()
  assert.deepEqual(await names(page), ['No. 1', 'No. 2'])
  await page.getByRole('checkbox', { name: 'Read No. 1' }).uncheck()
  await page.evaluate(() => {
    window.standInReader.waits = false
  })
  await button(page, 'Read 1').click()
  await page.locator('.systems svg').first().waitFor()
  const score = await storedScore(page, 'Studies 1, No. 2')
  assert.equal(score.title, 'Studies 1, No. 2')
  // Its part of the page, from over its line at 520 to the foot, is beside it.
  const original = page.getByRole('img', { name: 'Original page 1' })
  await original.waitFor()
  const height = await original.evaluate((picture) =>
    picture instanceof HTMLImageElement ? picture.naturalHeight : 0,
  )
  assert.ok(height > 580 && height < 740, `${height} pixels high`)
  // The reading of the whole was ended, and made none.
  await assert.rejects(storedScore(page, 'Studies 1'))
})
