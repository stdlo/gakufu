// The screen where a book is cut into its pieces: the cuts it proposes, how
// they are put right with a mouse, a finger, and the keys, and what is made of
// the pieces, read into notes or kept as pages. The reader itself is stood in
// for.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromiumOnly } from '@gakufu/test-browser'
import type { BrowserContextOptions, Locator, Page } from 'playwright'
import { addToList } from './begun.ts'
import { address, libraryListed, newContext } from './app.ts'
import {
  BOOK,
  type DrawnLine,
  names,
  photosOf,
  standInForReader,
} from './bookPages.ts'
import { chooseInRow, dropFile, goOn, openMore } from './editorPage.ts'
import { chooseInImport } from './madeBook.ts'
import { swipe } from './phonePage.ts'
import { keptOf, scoreDeleted, storedScore } from './savedScore.ts'
import { deleteForGood } from './trash.ts'

const TABLET = {
  viewport: { width: 820, height: 1180 },
  hasTouch: true,
  isMobile: true,
}
const PHONE = { ...TABLET, viewport: { width: 390, height: 844 } }
const NARROW_PHONE = { ...TABLET, viewport: { width: 320, height: 568 } }

type Opened = { page: Page; errors: string[] }

// The app with photos of pages chosen and a button of the form pressed.
async function choosePhotos(
  pages: DrawnLine[][],
  press: 'Read the notes' | 'Keep the pages',
  options: BrowserContextOptions = {},
): Promise<Opened> {
  const photos = await photosOf(pages)
  const context = await newContext(options)
  const page = await context.newPage()
  await page.addInitScript(standInForReader)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(address)
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await chooseInImport(page, photos)
  await page.getByRole('button', { name: press, exact: true }).click()
  return { page, errors }
}

// A book whose pieces are to be read into notes, open to be cut.
async function openBook(options: BrowserContextOptions = {}): Promise<Opened> {
  const opened = await choosePhotos(BOOK, 'Read the notes', options)
  await opened.page.getByLabel('Name of the book').waitFor()
  return opened
}

// The same book just kept as pages.
async function keepBook(options: BrowserContextOptions = {}): Promise<Opened> {
  const opened = await choosePhotos(BOOK, 'Keep the pages', options)
  const { page } = opened
  await page.getByLabel('Title').fill('Studies')
  await page.getByLabel('Composer').fill('A. Teacher')
  await button(page, 'Keep').click()
  await page.getByLabel('Name of the book').waitFor()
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
      pieces.map((piece) => piece.querySelectorAll('[data-place]').length + 1),
    )
}

// The place to cut over a line, counted from 0 over the whole book, that no
// piece begins with.
async function gapOver(page: Page, line: number): Promise<Locator> {
  let left = line
  for (const [piece, count] of (await lineCounts(page)).entries()) {
    if (left < count) {
      assert.ok(left > 0, `a piece begins with line ${line}`)
      return page
        .locator('.pieces > li')
        .nth(piece)
        .locator('[data-place]')
        .nth(left - 1)
    }
    left -= count
  }
  throw new Error(`There is no line ${line}`)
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
  await (await gapOver(page, 4)).click()
  assert.deepEqual(await lineCounts(page), [2, 2, 1, 1])
  assert.deepEqual(await names(page), ['No. 1', 'No. 2', 'No. 3', 'No. 4'])
  await (await gapOver(page, 1)).click()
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
  await drag(async () => (await middleOf(await gapOver(page, 1))).y - 4)
  assert.deepEqual(await lineCounts(page), [1, 4, 1])
  await drag(async () => (await middleOf(await gapOver(page, 2))).y + 4)
  assert.deepEqual(await lineCounts(page), [2, 3, 1])
  await drag(async (from) => from - 2000)
  assert.deepEqual(await lineCounts(page), [1, 4, 1])
  assert.deepEqual(errors, [])
})

test('`?` opens Help over the pieces of a book, and is typed in a name', async () => {
  const { page, errors } = await openBook()
  const help = page.getByRole('dialog', { name: 'Help' })
  const name = page.getByLabel('Name of the book')
  await name.press('?')
  assert.match(await name.inputValue(), /\?/)
  assert.equal(await help.isVisible(), false)
  await name.blur()
  await page.keyboard.press('?')
  await help.getByLabel('Search Help').waitFor()
  assert.deepEqual(errors, [])
})

test('with the keys a cut is made, moved, and taken away, and the keyboard stays on it', async () => {
  const { page, errors } = await openBook()
  const focused = () =>
    page.evaluate(() => document.activeElement?.getAttribute('aria-label'))
  await (await gapOver(page, 3)).focus()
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
  assert.ok(
    await (
      await gapOver(page, 3)
    ).evaluate((gap) => gap === document.activeElement),
  )
  assert.deepEqual(errors, [])
})

test(
  'on a tablet a finger cuts, joins, and drags a cut, and the places to cut are in sight and as high as a finger',
  chromiumOnly('it draws a finger over the screen with Chromium’s protocol'),
  async () => {
    const { page, errors } = await openBook(TABLET)
    const gap = await gapOver(page, 1)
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
    const to = await middleOf(await gapOver(page, 3))
    await swipe(page, { from, to: { x: from.x, y: to.y + 4 } })
    assert.deepEqual(await lineCounts(page), [3, 2, 1])
    assert.deepEqual(errors, [])
  },
)

for (const phone of [PHONE, NARROW_PHONE]) {
  const { width } = phone.viewport
  test(`on a phone ${width} wide the pieces are shown, ended, and ticked, and nothing goes past the side of the page`, async () => {
    const { page, errors } = await openBook(phone)
    await button(page, 'End No. 1').tap()
    await (await gapOver(page, 1)).tap()
    await page.getByRole('checkbox', { name: 'Read No. 2', exact: true }).tap()
    await button(page, 'Read 2').waitFor()
    assert.deepEqual(
      await page
        .locator('.cut-page > header > *, .piece-head > *, .piece-end > *')
        .evaluateAll((all) =>
          all
            .filter((one) => {
              const { left, right } = one.getBoundingClientRect()
              return left < 0 || right > window.innerWidth
            })
            .map((one) => one.outerHTML),
        ),
      [],
    )
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      ),
      0,
    )
    assert.deepEqual(errors, [])
  })
}

test('on a computer with a touch screen the keys scroll the pages as they open', async () => {
  const { page, errors } = await openBook({
    viewport: { width: 1024, height: 600 },
    hasTouch: true,
  })
  await page.reload()
  await page.getByLabel('Name of the book').waitFor()
  await page.keyboard.press('PageDown')
  await page.waitForFunction(
    () => (document.querySelector('.scroll-box')?.scrollTop ?? 0) > 0,
  )
  assert.deepEqual(errors, [])
})

test('“End” ends a piece before the next one, its end is moved with the keys, and “Join” takes it away', async () => {
  const { page, errors } = await openBook()
  const end = page.getByText('End of No. 2')
  await button(page, 'End No. 2').click()
  // Only the piece that is to end can be pressed.
  assert.deepEqual(await lineCounts(page), [1, 3, 1])
  await page.locator('[data-place]').first().click()
  await end.waitFor()
  const handle = button(page, 'Move the end of No. 2')
  assert.ok(await handle.evaluate((one) => one === document.activeElement))
  // What of each piece can be cut, and what is in no piece.
  const places = () =>
    page
      .locator('.pieces > li:nth-child(2) > div')
      .evaluateAll((all) =>
        all.map((one) => one.querySelectorAll('[data-place]').length),
      )
  assert.deepEqual(await places(), [0, 0, 0, 2])
  await handle.press('ArrowDown')
  assert.deepEqual(await places(), [0, 1, 0, 1])
  await button(page, 'Join what follows to No. 2').click()
  assert.equal(await end.count(), 0)
  assert.deepEqual(await lineCounts(page), [2, 3, 1])
  assert.deepEqual(errors, [])
})

// The share of what is drawn in a part of the page that is nearly white.
async function shareOfWhite(page: Page, part: Locator): Promise<number> {
  const picture = (await part.screenshot()).toString('base64')
  return page.evaluate(async (picture) => {
    const response = await fetch(`data:image/png;base64,${picture}`)
    const bitmap = await createImageBitmap(await response.blob())
    const { width, height } = bitmap
    const context = new OffscreenCanvas(width, height).getContext('2d')
    if (!context) throw new Error('The browser draws no picture')
    context.drawImage(bitmap, 0, 0)
    const { data } = context.getImageData(0, 0, width, height)
    let white = 0
    for (let at = 0; at < data.length; at += 4) {
      const [red = 0, green = 0, blue = 0] = data.slice(at, at + 3)
      if (Math.min(red, green, blue) > 200) white += 1
    }
    return white / (width * height)
  }, picture)
}

test('on a dark theme the pages to cut are light ink on a dark page', async () => {
  const { page, errors } = await openBook({ colorScheme: 'dark' })
  const strip = page.locator('.cut-page .strip').first()
  await strip.locator('img').evaluate((img: HTMLImageElement) => img.decode())
  const share = await shareOfWhite(page, strip)
  assert.ok(share > 0.01 && share < 0.5, `${share} of it is white`)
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
  await page.getByRole('checkbox', { name: 'Read No. 1', exact: true }).check()
  assert.equal(await instrument.count(), 0)
  await page.getByRole('checkbox', { name: 'Read No. 2', exact: true }).check()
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
    await page
      .getByRole('checkbox', { name: 'Read No. 2', exact: true })
      .isChecked(),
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
  const { page, errors } = await choosePhotos([six, six], 'Read the notes')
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
  await page.getByText('Reading 1 of 3: Studies 1, No. 1…').waitFor()
  await page.evaluate(() => window.dispatchEvent(new Event('next')))
  await page.getByText('Reading 2 of 3: Studies 1, No. 2…').waitFor()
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
  await libraryListed(page)
  await page.goBack()
  await page.getByLabel('Name of the book').waitFor()
  assert.deepEqual(await lineCounts(page), [5, 1])
  assert.deepEqual(errors, [])
})

const ONE_PIECE: DrawnLine[][] = [
  [{ top: 120, name: 'Air' }, { top: 320 }, { top: 520, isLast: true }],
]

test('pages with one piece are read with no more presses, as a score named for the file', async () => {
  const { page, errors } = await choosePhotos(ONE_PIECE, 'Read the notes')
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
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await chooseInImport(page, photos)
  await button(page, 'Read the notes').click()
  await button(page, 'Cut into pieces').click()
  await page.getByLabel('Name of the book').waitFor()
  await (await gapOver(page, 2)).click()
  assert.deepEqual(await names(page), ['No. 1', 'No. 2'])
  await page
    .getByRole('checkbox', { name: 'Read No. 1', exact: true })
    .uncheck()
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

test('a file dropped while notes are read is refused in words, over the library and where a book is cut, and the reading goes on', async () => {
  const photos = await photosOf(ONE_PIECE)
  const context = await newContext()
  const page = await context.newPage()
  await page.addInitScript(standInForReader)
  await page.goto(address)
  await page.evaluate(() => {
    window.standInReader.waits = true
  })
  await button(page, 'Import').click()
  await chooseInImport(page, photos)
  await button(page, 'Read the notes').click()
  const reading = page.getByText('Reading page 1 of 1…')
  const why = page.getByText(
    'No file opens while notes are read. Cancel that first.',
  )
  await reading.waitFor()
  for (const name of ['another.pdf', 'another.gakufu']) {
    await dropFile(page, name, 'Any')
    await why.waitFor()
    await reading.waitFor()
  }

  await button(page, 'Cut into pieces').click()
  await page.getByLabel('Name of the book').waitFor()
  await button(page, 'Read 1').click()
  await page.getByText('Reading 1 of 1: Studies 1…').waitFor()
  await dropFile(page, 'another.gakufu', 'Any')
  await why.waitFor()
  await page.evaluate(() => window.dispatchEvent(new Event('next')))
  await page.locator('.systems svg').first().waitFor()
  assert.equal((await storedScore(page, 'Studies 1')).title, 'Studies 1')
  await context.close()
})

test('a reading cancelled while its score is being saved leaves none in the library', async () => {
  const photos = await photosOf(ONE_PIECE)
  const context = await newContext()
  const page = await context.newPage()
  await page.addInitScript(standInForReader)
  await page.goto(address)
  await page.evaluate(() => {
    window.standInReader.waits = true
  })
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await chooseInImport(page, photos)
  await button(page, 'Read the notes').click()
  await page.getByText('Reading page 1 of 1…').waitFor()
  // The page is told, and Cancel pressed, before the browser has stored
  // anything.
  await button(page, 'Cancel').evaluate(async (cancel) => {
    window.dispatchEvent(new Event('next'))
    for (let turn = 0; turn < 20; turn += 1) await Promise.resolve()
    if (cancel instanceof HTMLElement) cancel.click()
  })
  // The score is stored whole before the page takes it out again.
  await scoreDeleted(page, 'Studies 1')
  await assert.rejects(storedScore(page, 'Studies 1'))
  await context.close()
})

test('a score that is pages is read into notes from its sheet, under its own name and with its own part of the pages as its original', async () => {
  const { page, errors } = await keepBook()
  await button(page, 'Keep 3').click()
  await page.getByRole('link', { name: /Studies, No. 3/ }).click()
  await button(page, 'More').click()
  const menu = page.locator('#more')
  await goOn(page, 'Turn into')
  assert.equal(
    await menu.getByLabel('Lines of one staff').inputValue(),
    'Piano',
  )
  await menu.getByRole('button', { name: 'Read', exact: true }).click()
  await page.locator('.systems svg').first().waitFor()
  const score = await storedScore(page, 'Studies, No. 3')
  assert.equal(score.composer, 'A. Teacher')
  assert.equal(score.parts[0]?.instrument, 'piano')
  const original = page.getByRole('img', { name: 'Original page 1' })
  await original.waitFor()
  const height = await original.evaluate((picture) =>
    picture instanceof HTMLImageElement ? picture.naturalHeight : 0,
  )
  assert.ok(height > 815 && height < 940, `${height} pixels high`)
  assert.deepEqual(errors, [])
})

test('a book that is kept as pages opens with its cuts proposed and nothing made of them, and one press makes them all, in a list that is read through', async () => {
  const { page, errors } = await keepBook()
  assert.deepEqual(await names(page), ['No. 1', 'No. 2', 'No. 3'])
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('link', { name: /^Studies\s*2 pages/ }).waitFor()
  assert.equal(await page.getByRole('link', { name: /No\. 1/ }).count(), 0)

  await page.goBack()
  await button(page, 'Keep 3').click()
  await button(page, 'Move Studies, No. 1').waitFor()
  assert.deepEqual(await listed(page), [
    'Studies, No. 1',
    'Studies, No. 2',
    'Studies, No. 3',
  ])
  await button(page, 'Read').click()
  const bar = page.locator('.list-steps')
  await bar.getByText('1 of 3').waitFor()
  await page.getByRole('img', { name: 'Page 1', exact: true }).waitFor()
  await page.keyboard.press('PageDown')
  await bar.getByText('2 of 3').waitFor()
  // Its part of each page, one under the other.
  await page.getByRole('img', { name: 'Pages 1, 2', exact: true }).waitFor()
  assert.deepEqual(errors, [])
})

// Opens the library, and the book in it, which stays open on the device.
async function openInLibrary(page: Page): Promise<void> {
  await page.goto(address)
  const book = page.locator('.book > details')
  await book.waitFor()
  if ((await book.getAttribute('open')) === null) {
    await book.locator('summary').click()
  }
}

// Opens the cuts of the book from the library.
async function cutAgain(page: Page, name = 'Studies'): Promise<void> {
  await page.goto(address)
  await chooseInRow(page, name, 'Turn into…', 'Cut into pieces')
  await page.getByLabel('Name of the book').waitFor()
}

test('a book that was cut opens as it was cut, and what is changed there is changed in its scores once they are kept again', async () => {
  const { page, errors } = await keepBook()
  await button(page, 'Keep 3').click()
  await button(page, 'Move Studies, No. 1').waitFor()
  // A title that a score was given by itself stays.
  await page.getByRole('link', { name: /Studies, No. 1/ }).click()
  await openMore(page, 'Name and composer')
  await page.getByLabel('Title').fill('Air')
  await page.getByLabel('Title').press('Enter')
  await page.getByRole('heading', { name: 'Air' }).waitFor()

  await cutAgain(page)
  await page
    .getByRole('checkbox', { name: 'Keep No. 3', exact: true })
    .uncheck()
  await page.getByLabel('Number or name').nth(1).fill('Minuet')
  await page.keyboard.press('Enter')
  await button(page, 'End Minuet').click()
  await page.locator('[data-place]').last().click()
  await button(page, 'Keep 2').click()
  await button(page, 'Move Air').waitFor()
  assert.deepEqual(await listed(page), ['Air', 'Studies, Minuet'])

  await cutAgain(page)
  assert.deepEqual(await names(page), ['No. 1', 'Minuet', 'No. 2'])
  await page.getByText('End of Minuet').waitFor()
  assert.equal(
    await page
      .getByRole('checkbox', { name: 'Keep No. 2', exact: true })
      .isChecked(),
    false,
  )
  assert.deepEqual(errors, [])
})

test('a book is renamed with its pieces, and the name, the order, and the scores it was given stay when its pieces are kept again', async () => {
  const { page, errors } = await keepBook()
  await button(page, 'Keep 3').click()
  await button(page, 'Move Studies, No. 3').press('ArrowUp')
  await button(page, 'Remove Studies, No. 1').click()
  await addToList(page, 'Ode to Joy')
  await page.getByLabel('Name', { exact: true }).fill('Lesson')
  await page.keyboard.press('Enter')
  await button(page, 'Move Lesson, No. 3').waitFor()
  const inList = ['Lesson, No. 3', 'Lesson, No. 2', 'Ode to Joy']
  assert.deepEqual(await listed(page), inList)

  await cutAgain(page, 'Lesson')
  await (await gapOver(page, 4)).click()
  await page.getByLabel('Number or name').nth(2).fill('2b')
  await page.keyboard.press('Enter')
  await button(page, 'Keep 4').click()
  await button(page, 'Move Lesson, No. 2b').waitFor()
  // The new piece is after the one it was cut from.
  assert.deepEqual(await listed(page), [
    'Lesson, No. 3',
    'Lesson, No. 2',
    'Lesson, No. 2b',
    'Ode to Joy',
  ])
  assert.equal(
    await page.getByLabel('Name', { exact: true }).inputValue(),
    'Lesson',
  )
  assert.deepEqual(errors, [])
})

test('a name that is being typed for a book, a piece of it, or a list is kept as the browser goes back', async () => {
  const { page, errors } = await keepBook()
  const leave = async () => {
    await page.goBack()
    await libraryListed(page)
    await page.goForward()
  }
  const book = page.getByLabel('Name of the book')
  await book.fill('Evening')
  await leave()
  await book.waitFor()
  assert.equal(await book.inputValue(), 'Evening')
  await page.getByLabel('Number or name').nth(1).fill('12')
  await leave()
  await book.waitFor()
  assert.deepEqual(await names(page), ['No. 1', 'No. 12', 'No. 13'])

  await button(page, 'Keep 3').click()
  const list = page.getByLabel('Name', { exact: true })
  await list.fill('Lesson')
  await page.goBack()
  await book.waitFor()
  await page.goForward()
  await list.waitFor()
  assert.equal(await list.inputValue(), 'Lesson')
  assert.deepEqual(errors, [])
})

// Stores the one list there is as an app did that knew no list to be a book, once
// a person had given it another name there.
async function storeAsPlainList(page: Page, name: string): Promise<void> {
  await page.evaluate(async (name) => {
    const database = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open('gakufu')
      request.onsuccess = () => resolve(request.result)
    })
    const transaction = database.transaction('lists', 'readwrite')
    const lists = transaction.objectStore('lists')
    const read = lists.getAll()
    read.onsuccess = () => {
      const [{ id, scores }] = read.result
      lists.put({ id, name, scores })
    }
    await new Promise((resolve) => {
      transaction.oncomplete = resolve
    })
    database.close()
  }, name)
}

test('a book that an older app stored as a plain list is one row again, and its new name reaches its pieces', async () => {
  const { page, errors } = await keepBook()
  await button(page, 'Keep 3').click()
  await button(page, 'Move Studies, No. 1').waitFor()
  // The score of all its pages is in it already.
  await button(page, 'Add').click()
  await button(page, 'Add Ode to Joy').waitFor()
  assert.equal(await button(page, 'Add Studies').count(), 0)
  await button(page, 'Close').click()
  await openInLibrary(page)
  await storeAsPlainList(page, 'Lesson')
  await page.reload()
  await page.locator('.book').getByText('Lesson', { exact: true }).waitFor()
  assert.deepEqual(await page.locator('.in-book .title').allTextContents(), [
    'All pages',
    'No. 1',
    'No. 2',
    'No. 3',
  ])

  await button(page, 'More for Lesson').click()
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await page.getByLabel('Name', { exact: true }).fill('Evening')
  await page.keyboard.press('Enter')
  await button(page, 'Move Evening, No. 1').waitFor()
  assert.deepEqual(await listed(page), [
    'Evening, No. 1',
    'Evening, No. 2',
    'Evening, No. 3',
  ])
  assert.deepEqual(errors, [])
})

test('a book that was cut in another tab since is not cut over that, and no score made there is lost', async () => {
  const { page, errors } = await keepBook()
  const other = await page.context().newPage()
  await other.goto(page.url())
  await other.getByLabel('Name of the book').waitFor()
  await (await gapOver(other, 1)).click()
  await button(other, 'Keep 4').click()
  await button(other, 'Move Studies, No. 4').waitFor()

  await page.getByLabel('Number or name').nth(1).fill('Minuet')
  await page.keyboard.press('Enter')
  const why = page.getByText(
    'The pieces were changed in another tab. Reload to see them.',
  )
  await why.waitFor()
  await button(page, 'Keep 3').click()
  await why.waitFor()
  await page.reload()
  await page.getByLabel('Name of the book').waitFor()
  assert.deepEqual(await names(page), ['No. 1', 'No. 2', 'No. 3', 'No. 4'])
  await openInLibrary(page)
  await page.getByRole('link', { name: /^No. 4/ }).waitFor()
  // What is changed from there on is kept.
  await cutAgain(page)
  await page.getByLabel('Number or name').nth(1).fill('Minuet')
  await page.keyboard.press('Enter')
  await button(page, 'Keep 4').click()
  await button(page, 'Move Studies, Minuet').waitFor()
  assert.deepEqual(errors, [])
})

// Deletes what a row of the library stands for from its menu, and then for
// good. `title` is what it is called in the trash.
async function deleteWhole(
  page: Page,
  row: string,
  title: string,
): Promise<void> {
  await button(page, `More for ${row}`).click()
  await page.getByRole('button', { name: /^Delete/ }).click()
  await deleteForGood(page, title)
}

test('a piece whose score is deleted for good is left out when the pieces are kept again, and is made anew once it is ticked', async () => {
  const { page, errors } = await keepBook()
  await button(page, 'Keep 3').click()
  const second = page.getByRole('link', { name: /Studies, No. 2/ })
  const id = (await second.getAttribute('href'))?.split('/').at(-1) ?? ''
  await openInLibrary(page)
  await deleteWhole(page, 'No. 2', 'Studies, No. 2')
  assert.deepEqual(await keptOf(page, id), [])

  await cutAgain(page)
  assert.deepEqual(await names(page), ['No. 1', 'No. 2', 'No. 3'])
  await button(page, 'Keep 2').click()
  await button(page, 'Move Studies, No. 3').waitFor()
  assert.deepEqual(await listed(page), ['Studies, No. 1', 'Studies, No. 3'])

  await cutAgain(page)
  await page.getByRole('checkbox', { name: 'Keep No. 2', exact: true }).check()
  await button(page, 'Keep 3').click()
  await button(page, 'Move Studies, No. 2').waitFor()
  assert.deepEqual(await listed(page), [
    'Studies, No. 1',
    'Studies, No. 2',
    'Studies, No. 3',
  ])
  assert.deepEqual(errors, [])
})

test('a book that is open to be cut makes no score that another tab has deleted for good since, and is gone with the last of them', async () => {
  const { page, errors } = await keepBook()
  await button(page, 'Keep 3').click()
  await button(page, 'Move Studies, No. 1').waitFor()
  await cutAgain(page)
  const other = await page.context().newPage()
  await openInLibrary(other)
  await deleteWhole(other, 'No. 2', 'Studies, No. 2')

  await page.bringToFront()
  await button(page, 'Keep 3').click()
  const why = page.getByText(
    'The pieces were changed in another tab. Reload to see them.',
  )
  await why.waitFor()
  await page.reload()
  await button(page, 'Keep 2').waitFor()

  await other.bringToFront()
  await deleteWhole(other, 'Studies', 'Studies')
  await page.bringToFront()
  await button(page, 'Keep 2').click()
  await why.waitFor()
  await page.reload()
  await button(page, 'New').waitFor()
  assert.equal(await page.getByText(/Studies/).count(), 0)
  assert.deepEqual(errors, [])
})

test('a score that was read of a piece and is deleted for good leaves the piece to be read again', async () => {
  const { page, errors } = await openBook()
  await page.getByRole('checkbox', { name: 'All' }).uncheck()
  await page.getByRole('checkbox', { name: 'Read No. 1', exact: true }).check()
  await button(page, 'Read 1').click()
  await page.locator('.systems svg').first().waitFor()
  const id = decodeURIComponent(page.url().split('/').at(-1) ?? '')
  await page.goBack()
  await page.getByRole('link', { name: 'Open the score' }).waitFor()
  const bookAddress = page.url()

  await page.goto(address)
  await deleteWhole(page, 'Studies 1, No. 1', 'Studies 1, No. 1')
  assert.deepEqual(await keptOf(page, id), [])

  await page.goto(bookAddress)
  await page.getByRole('checkbox', { name: 'All' }).check()
  await button(page, 'Read 3').waitFor()
  assert.equal(
    await page.getByRole('link', { name: 'Open the score' }).count(),
    0,
  )
  assert.deepEqual(errors, [])
})

// The parts that a score of the book has of its pages, and how high each page
// of the book is.
function partsOf(page: Page, score: string): Promise<unknown> {
  return page.evaluate(async (wanted) => {
    const database = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open('gakufu')
      request.onsuccess = () => resolve(request.result)
    })
    const all = <Stored>(name: string) =>
      new Promise<Stored[]>((resolve) => {
        const read = database.transaction(name).objectStore(name).getAll()
        read.onsuccess = () => resolve(read.result)
      })
    const pieces = await all<{ title: string; piece: { parts: unknown } }>(
      'pieces',
    )
    const [book] = await all<{ pages: { height: number }[] }>('books')
    database.close()
    return {
      parts: pieces.find(({ title }) => title === wanted)?.piece.parts,
      heights: book?.pages.map(({ height }) => height),
    }
  }, score)
}

test('a page that is turned is whole in every piece that has it, and one that a piece is cut on is not turned', async () => {
  const [first = [], second = []] = BOOK
  const whole: DrawnLine[] = [
    { top: 120, name: 'No. 4' },
    { top: 320, isLast: true },
  ]
  const { page, errors } = await choosePhotos(
    [first, second, whole],
    'Keep the pages',
  )
  await page.getByLabel('Title').fill('Studies')
  await button(page, 'Keep').click()
  await button(page, 'Keep 4').click()
  const menu = page.locator('#more')
  const openMenu = async (name: string) => {
    await openInLibrary(page)
    await page.getByRole('link', { name: new RegExp(`^${name}`) }).click()
    await openMore(page, 'Pages')
  }
  const turn = menu.getByRole('button', { name: 'Page 1', exact: true })
  await button(page, 'Move Studies, No. 4').waitFor()
  await openMenu('No. 4')
  await turn.click()
  await menu.getByText('Cleaning it again…').waitFor()
  await menu.getByText('Cleaning it again…').waitFor({ state: 'detached' })
  assert.deepEqual(await partsOf(page, 'Studies, No. 4'), {
    parts: [{ page: 2, top: 0, bottom: 850 }],
    heights: [1100, 1100, 850],
  })

  await openMenu('No. 3')
  await turn.click()
  await menu
    .getByText('A piece is cut on it. Join the pieces, then turn it.')
    .waitFor()
  await menu.getByRole('button', { name: 'Back' }).click()
  await menu.getByRole('button', { name: 'Duplicate' }).click()
  await page.waitForFunction(() => document.title.startsWith('Copy of'))
  // With the cut taken away, only the copy has a part of the page.
  await cutAgain(page)
  await button(page, 'Join No. 3 to the one before').click()
  await button(page, 'Join No. 2 to the one before').click()
  await button(page, 'Keep 2').click()
  await button(page, 'Move Studies, No. 1').waitFor()
  await openMenu('No. 1')
  await menu.getByRole('button', { name: 'Page 2', exact: true }).click()
  await menu
    .getByText(
      '“Copy of Studies, No. 3” is a part of it. Delete that, then turn it.',
    )
    .waitFor()
  assert.deepEqual(errors, [])
})

// How many of the book's scores are in the library, how many of the pictures
// kept beside scores have none, and how many scores each list has.
function kept(page: Page): Promise<unknown> {
  return page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open('gakufu')
      request.onsuccess = () => resolve(request.result)
    })
    const all = (name: string) =>
      new Promise<{ id: string; title: string; scores: string[] }[]>(
        (resolve) => {
          const read = database.transaction(name).objectStore(name).getAll()
          read.onsuccess = () => resolve(read.result)
        },
      )
    const scores = await all('scores')
    const sources = await all('sources')
    const lists = await all('lists')
    database.close()
    return {
      scores: scores.filter(({ title }) => title.startsWith('Studies')).length,
      picturesAlone: sources.filter(
        (source) => !scores.some(({ id }) => id === source.id),
      ).length,
      lists: lists.map((list) => list.scores.length),
    }
  })
}

test('one piece that is read of several leaves the book as it was cut, to go back to, also once the page is loaded again', async () => {
  const { page, errors } = await openBook()
  await (await gapOver(page, 1)).click()
  await page.getByLabel('Number or name').nth(2).fill('16a')
  await page.keyboard.press('Enter')
  await page.getByRole('checkbox', { name: 'All' }).uncheck()
  await page.getByRole('checkbox', { name: 'Read No. 1', exact: true }).check()
  await button(page, 'Read 1').click()
  await page.locator('.systems svg').first().waitFor()

  const isAsLeft = async () => {
    await page.getByRole('link', { name: 'Open the score' }).waitFor()
    assert.deepEqual(await names(page), ['No. 1', 'No. 2', 'No. 16a', 'No. 17'])
    assert.deepEqual(await lineCounts(page), [1, 1, 3, 1])
    await button(page, 'Read 0').waitFor()
  }
  await page.goBack()
  await isAsLeft()
  await page.reload()
  await isAsLeft()

  // The rest go into one list with it.
  await page.getByRole('checkbox', { name: 'All' }).check()
  await button(page, 'Read 3').click()
  await button(page, 'Move Studies 1, No. 1').waitFor()
  assert.deepEqual(await listed(page), [
    'Studies 1, No. 1',
    'Studies 1, No. 2',
    'Studies 1, No. 16a',
    'Studies 1, No. 17',
  ])
  assert.deepEqual(await kept(page), {
    scores: 4,
    picturesAlone: 0,
    lists: [4],
  })
  assert.deepEqual(errors, [])
})

test('a page on which no line is found is shown in the piece it goes on with, and goes to the reader with it', async () => {
  const [first = [], second = []] = BOOK
  const { page, errors } = await choosePhotos(
    [[], first, [], second],
    'Read the notes',
  )
  await page.getByLabel('Name of the book').waitFor()
  assert.deepEqual(
    await page
      .locator('.pieces > li')
      .evaluateAll((pieces) =>
        pieces.map((piece) => piece.querySelectorAll('.strip').length),
      ),
    [2, 3, 1],
  )
  await button(page, 'Read 3').click()
  await button(page, 'Move Studies 1, No. 1').waitFor()
  const [asked = []] = await page.evaluate(() => window.standInReader.asked)
  assert.deepEqual(
    asked.map((heights) => heights.length),
    [2, 3, 1],
  )
  assert.deepEqual(errors, [])
})

test('“All” leaves a piece alone that was read, and one that is ticked and read again takes its place in the list', async () => {
  const { page, errors } = await openBook()
  await page.evaluate(() => {
    window.standInReader.breaksAt = 1
  })
  await button(page, 'Read 3').click()
  await page.getByText('1 piece wasn’t read. It is still ticked.').waitFor()
  const all = page.getByRole('checkbox', { name: 'All' })
  await all.uncheck()
  await all.check()
  await button(page, 'Read 1').waitFor()
  await page.getByRole('checkbox', { name: 'Read No. 1', exact: true }).check()
  await button(page, 'Read 2').click()
  await button(page, 'Move Studies 1, No. 1').waitFor()
  assert.deepEqual(await listed(page), [
    'Studies 1, No. 1',
    'Studies 1, No. 2',
    'Studies 1, No. 3',
  ])
  assert.deepEqual(errors, [])
})

test('a score that is still being stored as the page is left is known of when it is gone back to', async () => {
  const { page, errors } = await openBook()
  await page.evaluate(() => {
    window.standInReader.waits = true
    // The pictures of the first score, which are stored before it, are not
    // given until that is asked for.
    const real = Blob.prototype.arrayBuffer
    Blob.prototype.arrayBuffer = async function wait() {
      Blob.prototype.arrayBuffer = real
      const told = new Promise((resolve) =>
        window.addEventListener('store', resolve, { once: true }),
      )
      window.dispatchEvent(new Event('storing'))
      await told
      return real.call(this)
    }
  })
  await button(page, 'Read 3').click()
  await page.getByText('Reading 1 of 3: Studies 1, No. 1…').waitFor()
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        window.addEventListener('storing', resolve, { once: true })
        window.dispatchEvent(new Event('next'))
      }),
  )
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await libraryListed(page)
  await page.goBack()
  await page.evaluate(() => {
    window.standInReader.waits = false
    window.dispatchEvent(new Event('store'))
  })
  await button(page, 'Read 2').click()
  await button(page, 'Move Studies 1, No. 1').waitFor()
  assert.deepEqual(await kept(page), {
    scores: 3,
    picturesAlone: 0,
    lists: [3],
  })
  assert.deepEqual(errors, [])
})

test('a reading stops at the first piece the browser has no room for, says so once, and leaves no pictures behind', async () => {
  const { page, errors } = await openBook()
  await page.evaluate(() => {
    window.standInReader.waits = true
  })
  await button(page, 'Read 3').click()
  await page.getByText('Reading 1 of 3: Studies 1, No. 1…').waitFor()
  await page.evaluate(() => window.dispatchEvent(new Event('next')))
  await page.locator('.pieces p').getByText('Read').waitFor()
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function refuse(...sent) {
      if (this.name === 'scores') {
        throw new DOMException('No room', 'QuotaExceededError')
      }
      return put.apply(this, sent)
    }
    window.dispatchEvent(new Event('next'))
  })
  await page
    .getByText('The browser couldn’t store it. Make room, then “Read”.')
    .waitFor()
  await button(page, 'Read 2').waitFor()
  assert.equal(await page.locator('.problem').count(), 1)
  assert.deepEqual(await kept(page), {
    scores: 1,
    picturesAlone: 0,
    lists: [1],
  })
  assert.deepEqual(errors, [])
})

test('a double click on “Read” reads, and does not cancel it', async () => {
  const { page, errors } = await openBook()
  await page.evaluate(() => {
    window.standInReader.waits = true
  })
  await button(page, 'Read 3').dblclick()
  await page.getByText('Reading 1 of 3: Studies 1, No. 1…').waitFor()
  await button(page, 'Cancel').click()
  await button(page, 'Read 3').waitFor()
  assert.deepEqual(errors, [])
})
