// Books kept as their own pages, from a PDF or photos: taking them, reading
// them on a music stand, and cutting them into the scores that are in them.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromiumOnly } from '@gakufu/test-browser'
import type { Locator, Page } from 'playwright'
import { address, newContext } from './app.ts'
import { madePage, photoOf, printedPdf, scannedPdf } from './madeBook.ts'
import type { ChosenFile } from './madeBook.ts'

const UPRIGHT = { width: 820, height: 1180 }
const ON_ITS_SIDE = { width: 1180, height: 820 }
const PHONE = { width: 390, height: 844 }
const NARROW_PHONE = { width: 320, height: 568 }

type Opened = { page: Page; errors: string[] }

async function openApp(viewport = UPRIGHT): Promise<Opened> {
  const context = await newContext({ viewport, hasTouch: true, isMobile: true })
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(address)
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  return { page, errors }
}

function button(page: Page, name: string): Locator {
  return page.getByRole('button', { name, exact: true })
}

async function chooseFiles(
  page: Page,
  files: ChosenFile | ChosenFile[],
): Promise<void> {
  await button(page, 'Import PDF').tap()
  await page.getByLabel('PDF or photos').setInputFiles(files)
  await button(page, 'Keep as pages').tap()
}

// What of the pages is in sight.
function inSight(page: Page): Locator {
  return page.locator('.pages > .screen:not([aria-hidden="true"])')
}

// Resolves once the screen in sight is of these pages, and is drawn.
async function shows(page: Page, pages: string): Promise<void> {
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
async function keepPages(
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

async function toLibrary(page: Page): Promise<void> {
  await page.goto(address)
  await button(page, 'Import PDF').waitFor()
}

async function openRow(page: Page, title: string): Promise<void> {
  await toLibrary(page)
  await page.getByRole('link', { name: title }).first().tap()
}

// Brings the bars back and opens the score's own menu.
async function openMenu(page: Page): Promise<Locator> {
  if (await page.locator('.editor[data-reading]').count()) {
    await page.keyboard.press('Escape')
  }
  await button(page, 'This score').tap()
  const menu = page.locator('#this-score')
  await menu.waitFor()
  return menu
}

// How many records each store has that a book is kept in.
function stored(page: Page): Promise<Record<string, number>> {
  return page.evaluate(async () => {
    const names = ['books', 'bookBytes', 'pieces']
    const database = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open('gakufu')
      request.onsuccess = () => resolve(request.result)
    })
    const transaction = database.transaction(names)
    const counts = await Promise.all(
      names.map(
        (name) =>
          new Promise<[string, number]>((resolve) => {
            const request = transaction.objectStore(name).count()
            request.onsuccess = () => resolve([name, request.result])
          }),
      ),
    )
    database.close()
    return Object.fromEntries(counts)
  })
}

async function until(isSo: () => Promise<boolean>): Promise<void> {
  while (!(await isSo())) await new Promise((next) => setTimeout(next, 50))
}

// How dark the page in sight is on average, from 0 for white to 1, and how
// light the paper at its edge is, from 0 to 255.
function paperOf(page: Page): Promise<number> {
  return page.evaluate(() => {
    const canvases = document.querySelectorAll<HTMLCanvasElement>(
      '.pages > .screen:not([aria-hidden="true"]) canvas',
    )
    const canvas = [...canvases].at(-1)
    if (!canvas) throw new Error('No page')
    const small = new OffscreenCanvas(canvas.width, canvas.height)
    const context = small.getContext('2d')
    if (!context) throw new Error('No context')
    context.drawImage(canvas, 0, 0)
    const { data } = context.getImageData(4, 4, 8, 8)
    return data.reduce((sum, light) => sum + light, 0) / data.length
  })
}

const THREE_PAGES = await scannedPdf(
  [1, 2, 3].map((seed) => madePage({ space: 10, seed })),
)

test('a scanned book is told its size before it is kept, and is then a score among the scores, found by its name and opened for reading', async () => {
  const { page, errors } = await openApp()
  await chooseFiles(page, THREE_PAGES)
  await page.getByText(/^3 pages, \d\.\d MB$/).waitFor()
  assert.equal(await page.getByLabel('Title').inputValue(), 'Finger book')
  await page.getByLabel('Title').fill('Five fingers')
  await page.getByLabel('Composer').fill('A. Teacher')
  await button(page, 'Keep').tap()
  await shows(page, 'Page 1')
  await page.locator('.editor[data-reading]').waitFor()

  await toLibrary(page)
  await page.getByRole('searchbox').fill('five')
  const row = page.getByRole('link', { name: /Five fingers/ })
  assert.match((await row.textContent()) ?? '', /3 pages · /)
  assert.equal(await page.locator('.rows > li').count(), 1)
  await row.tap()
  await shows(page, 'Page 1')
  assert.equal(await page.title(), 'Five fingers · Gakufu')
  assert.deepEqual(errors, [])
})

test('a book that is cancelled, while it is taken or once its size is told, leaves nothing behind', async () => {
  const { page } = await openApp()
  await chooseFiles(page, THREE_PAGES)
  await page.getByText('Taking page 2 of 3…').waitFor()
  await button(page, 'Cancel').tap()
  const nothing = { books: 0, bookBytes: 0, pieces: 0 }
  await until(async () => (await stored(page)).books === 0)
  assert.deepEqual(await stored(page), nothing)

  await button(page, 'Keep as pages').tap()
  await button(page, 'Keep').waitFor()
  // The PDF in two pieces, and the cleaned picture of each page.
  assert.equal((await stored(page)).bookBytes, 5)
  await button(page, 'Cancel').tap()
  await until(async () => (await stored(page)).books === 0)
  assert.deepEqual(await stored(page), nothing)
})

test('what can’t be kept as pages says why, and the file can be chosen again', async () => {
  const { page } = await openApp()
  const damaged = {
    name: 'Torn.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4 and no more'),
  }
  await chooseFiles(page, damaged)
  await page
    .getByText('Torn.pdf couldn’t be opened as a PDF. Try another copy.')
    .waitFor()
  await page
    .getByLabel('PDF or photos')
    .setInputFiles([printedPdf(1), photoOf(madePage({ space: 6 }), 'one.png')])
  await button(page, 'Keep as pages').tap()
  await page
    .getByText('One PDF, or photos: not both, and not two PDFs.')
    .waitFor()
  assert.deepEqual(await stored(page), { books: 0, bookBytes: 0, pieces: 0 })
})

test('letters whose font a PDF names and does not hold are drawn with the one the app has for it', async () => {
  const { page } = await openApp()
  const [font] = await Promise.all([
    page.waitForResponse(/FoxitSerif\.pfb$/),
    keepPages(page, printedPdf(1)),
  ])
  assert.equal(font.status(), 200)
})

test('pages are turned by a tap, a swipe, and a pedal’s keys, two side by side on a screen on its side, and a book opens where it was left', async () => {
  const { page } = await openApp()
  await keepPages(page, printedPdf(5))
  await shows(page, 'Page 1')
  await page.touchscreen.tap(700, 600)
  await shows(page, 'Page 2')
  await page.touchscreen.tap(100, 600)
  await shows(page, 'Page 1')
  for (const [key, shown] of [
    ['PageDown', 'Page 2'],
    ['ArrowRight', 'Page 3'],
    ['ArrowUp', 'Page 2'],
    ['Space', 'Page 3'],
  ] as const) {
    await page.keyboard.press(key)
    await shows(page, shown)
  }
  const drawn = (kind: string, x: number) =>
    page.locator('.pages').dispatchEvent(kind, {
      pointerId: 5,
      pointerType: 'touch',
      isPrimary: true,
      button: 0,
      clientX: x,
      clientY: 600,
    })
  await drawn('pointerdown', 600)
  await drawn('pointermove', 400)
  await drawn('pointerup', 300)
  await shows(page, 'Page 4')

  // As after the app was put away: the page it was left at, with its pair.
  await openRow(page, 'Printed')
  await shows(page, 'Page 4')
  await page.setViewportSize(ON_ITS_SIDE)
  await shows(page, 'Pages 3, 4')
  await page.keyboard.press('PageDown')
  await shows(page, 'Page 5')
  await page.touchscreen.tap(590, 400)
  await page.locator('.editor:not([data-reading])').waitFor()
})

test('the next page is drawn before it is turned to, and no page is held that is not next to the one in sight', async () => {
  const { page } = await openApp()
  await keepPages(page, printedPdf(12))
  const held = () =>
    page
      .locator('.pages > .screen')
      .evaluateAll((all) => all.map((screen) => screen.ariaLabel))
  await until(
    async () => (await page.locator('canvas[data-drawn]').count()) === 2,
  )
  assert.deepEqual(await held(), ['Page 1', 'Page 2'])
  for (let turn = 0; turn < 6; turn += 1) {
    await page.keyboard.press('PageDown')
    // It is there in the frame it is turned to.
    assert.equal(await inSight(page).locator('canvas[data-drawn]').count(), 1)
    await until(
      async () => (await page.locator('canvas[data-drawn]').count()) === 3,
    )
  }
  assert.deepEqual((await held()).toSorted(), ['Page 6', 'Page 7', 'Page 8'])
})

test('a scan is shown on white paper, as it was while it is held or O is, and stays as it was, a page or the book, once that is chosen', async () => {
  const { page } = await openApp()
  await keepPages(page, THREE_PAGES)
  await shows(page, 'Page 1')
  assert.ok((await paperOf(page)) > 253)

  const over = page.locator('.screen.over canvas[data-drawn]')
  await page.keyboard.down('o')
  await over.waitFor()
  await page.keyboard.up('o')
  await over.waitFor({ state: 'detached' })
  await page.mouse.move(700, 600)
  await page.mouse.down()
  await over.waitFor()
  await page.mouse.up()
  await over.waitFor({ state: 'detached' })
  // To hold a page is not to turn it.
  await shows(page, 'Page 1')

  const menu = await openMenu(page)
  await menu.getByLabel('Page 1').tap()
  await until(async () => (await paperOf(page)) < 235)
  await menu.getByLabel('Whole book').tap()
  await menu.getByRole('checkbox', { checked: true }).nth(1).waitFor()
  await openRow(page, 'Finger book')
  await shows(page, 'Page 1')
  await page.keyboard.press('PageDown')
  await shows(page, 'Page 2')
  assert.ok((await paperOf(page)) < 235)
  await (await openMenu(page)).getByLabel('Whole book').tap()
  await until(async () => (await paperOf(page)) > 253)
})

test('a page that came upside down is turned the right way up, and one press turns it a quarter', async () => {
  const { page } = await openApp()
  await keepPages(page, [
    photoOf(madePage({ space: 9 }), 'one.png'),
    photoOf(madePage({ space: 9, seed: 2 }), 'two.png', { slant: 178 }),
  ])
  const turns = () =>
    page.evaluate(
      () =>
        new Promise((resolve) => {
          const request = indexedDB.open('gakufu')
          request.onsuccess = () => {
            const all = request.result
              .transaction('books')
              .objectStore('books')
              .getAll()
            all.onsuccess = () =>
              resolve(
                all.result.flatMap(({ pages }) =>
                  pages.map(
                    ({ cleaned }: { cleaned?: { turn: number } }) =>
                      cleaned?.turn,
                  ),
                ),
              )
            request.result.close()
          }
        }),
    )
  assert.deepEqual(await turns(), [0, 2])
  const menu = await openMenu(page)
  await menu.getByRole('button', { name: 'Page 1', exact: true }).tap()
  await menu.getByText('Cleaning it again…').waitFor()
  await menu.getByText('Cleaning it again…').waitFor({ state: 'detached' })
  assert.deepEqual(await turns(), [1, 2])
})

test('what only notes can do is not there on a score that is pages, and its name, its copy, and its deletion are as any score’s', async () => {
  const { page } = await openApp()
  await keepPages(page, printedPdf(2))
  const menu = await openMenu(page)
  const names = await page
    .locator('.editor > .bar button, #this-score button')
    .evaluateAll((all) =>
      all.map((one) => one.getAttribute('title') ?? one.textContent.trim()),
    )
  assert.deepEqual(names.toSorted(), [
    '?',
    'Close',
    'Cut into pieces',
    'Duplicate',
    'Export PDF',
    'Help',
    'Help (F1)',
    'Options',
    'Options',
    'Read (R)',
    'This score',
  ])
  await menu.getByLabel('Title').fill('Sonatina')
  await menu.getByLabel('Composer').fill('A. Teacher')
  await menu.getByLabel('Composer').blur()
  await page.getByRole('heading', { name: 'Sonatina' }).waitFor()
  await menu.getByRole('button', { name: 'Duplicate' }).tap()
  await page.waitForFunction(
    () => document.title === 'Copy of Sonatina · Gakufu',
  )
  // The pages of both are stored once.
  assert.deepEqual(await stored(page), { books: 1, bookBytes: 1, pieces: 2 })

  await toLibrary(page)
  await button(page, 'More for Copy of Sonatina').tap()
  await page.getByRole('menuitem', { name: 'Delete' }).tap()
  await page.getByText('Undo').waitFor()
  await page.reload()
  await page.getByRole('link', { name: /^Sonatina/ }).waitFor()
  assert.equal(await page.getByRole('link', { name: /Copy of/ }).count(), 0)
})

test('the pages of a book are cleared with the last score of it, two days after it is deleted', async () => {
  const { page } = await openApp()
  await keepPages(page, printedPdf(2))
  await (await openMenu(page)).getByRole('button', { name: 'Duplicate' }).tap()
  await page.waitForFunction(() => document.title.startsWith('Copy of'))
  const day = 24 * 60 * 60 * 1000
  let now = Date.now()
  // The library opened so many days later, with one score fewer than now.
  async function deleteAndWait(title: string) {
    await toLibrary(page)
    await button(page, `More for ${title}`).tap()
    await page.getByRole('menuitem', { name: 'Delete' }).tap()
    await page.getByText('Undo').waitFor()
    now += 3 * day
    await page.clock.setFixedTime(now)
    await page.reload()
    await button(page, 'Import PDF').waitFor()
  }
  await deleteAndWait('Copy of Printed')
  await until(async () => (await stored(page)).pieces === 1)
  assert.deepEqual(await stored(page), { books: 1, bookBytes: 1, pieces: 1 })
  await deleteAndWait('Printed')
  await until(async () => (await stored(page)).books === 0)
  assert.deepEqual(await stored(page), { books: 0, bookBytes: 0, pieces: 0 })
})

test('print is exported as the file it came as, and a scan as a PDF of its cleaned pages', async () => {
  const { page } = await openApp()
  const printed = printedPdf(3)
  await keepPages(page, printed)
  async function exported(from: Locator): Promise<Buffer> {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      from.getByRole('button', { name: 'Export PDF' }).tap(),
    ])
    assert.match(download.suggestedFilename(), /\.pdf$/)
    const chunks: Buffer[] = []
    for await (const chunk of await download.createReadStream()) {
      chunks.push(chunk)
    }
    return Buffer.concat(chunks)
  }
  assert.ok((await exported(await openMenu(page))).equals(printed.buffer))

  await toLibrary(page)
  await keepPages(page, THREE_PAGES)
  const cleaned = (await exported(await openMenu(page))).toString('latin1')
  assert.match(cleaned, /^%PDF-/)
  assert.match(cleaned, /\/Count 3/)
})

test('a book is cut into its pieces where each starts, named and numbered, and is then a list of them that is read through', async () => {
  const { page, errors } = await openApp()
  await keepPages(page, THREE_PAGES)
  await (
    await openMenu(page)
  )
    .getByRole('button', { name: 'Cut into pieces' })
    .tap()
  await page.getByText('Press where each piece starts.').waitFor()
  const face = (number: number) => button(page, `Page ${number}`)
  // How far down a page to press: a staff is 18 spaces of the page's 170 from
  // the next, and the first starts at 16.
  async function press(number: number, share: number) {
    const box = await face(number).boundingBox()
    if (!box) throw new Error('No page')
    await face(number).tap({
      position: { x: box.width * 0.7, y: box.height * share },
    })
  }
  const cut = (title: string) => page.getByRole('group', { name: title })
  await press(1, 0.05)
  await cut('Finger book, No. 1').waitFor()
  // On the fifth staff, which then is the first of the piece.
  await press(1, 0.54)
  await cut('Finger book, No. 2').waitFor()
  await press(3, 0.05)
  await cut('Finger book, No. 3').waitFor()

  const name = page.getByLabel('Name of Finger book, No. 2')
  await name.fill('Minuet')
  await name.press('Enter')
  // Where a piece ends, if not at the next one's start.
  await cut('Minuet').getByRole('button', { name: 'End' }).tap()
  await page.getByText('Press where “Minuet” ends.').waitFor()
  await press(2, 0.3)
  await cut('End of Minuet').waitFor()

  await button(page, 'Read').tap()
  await page.locator('.list-bar').getByText('1 of 3').waitFor()
  await shows(page, 'Page 1')
  await page.keyboard.press('PageDown')
  await page.locator('.list-bar').getByText('2 of 3').waitFor()
  await shows(page, 'Pages 1, 2')
  // Its four staves of the first page and the next two or three, and neither
  // the staves before it nor those after its end.
  const shares = await page
    .locator('.pages > .screen:not([aria-hidden="true"]) .drawing')
    .evaluateAll((all) => all.map((one) => one.clientHeight / one.clientWidth))
  assert.equal(shares.length, 2)
  assert.ok((shares[0] ?? 0) > 0.5 && (shares[0] ?? 0) < 0.8)
  assert.ok((shares[1] ?? 0) > 0.25 && (shares[1] ?? 0) < 0.55)
  await page.keyboard.press('PageDown')
  await page.locator('.list-bar').getByText('3 of 3').waitFor()

  await toLibrary(page)
  await page.getByRole('link', { name: /Finger book\s*3 scores/ }).waitFor()
  await page.getByRole('link', { name: /^Minuet\s*2 pages/ }).waitFor()
  assert.deepEqual(await stored(page), { books: 1, bookBytes: 5, pieces: 4 })

  // A cut that is removed takes its score along, and the piece before runs on.
  await button(page, 'More for Minuet').tap()
  await page.getByRole('menuitem', { name: 'Cut into pieces' }).tap()
  await cut('Minuet').getByRole('button', { name: 'Remove' }).tap()
  await cut('Finger book, No. 2').waitFor()
  await until(async () => (await stored(page)).pieces === 3)
  assert.equal(await cut('Finger book, No. 3').count(), 0)
  assert.deepEqual(errors, [])
})

test('a cut is moved by its handle, and with the arrow keys', async () => {
  const { page } = await openApp()
  await keepPages(page, printedPdf(1))
  await (
    await openMenu(page)
  )
    .getByRole('button', { name: 'Cut into pieces' })
    .tap()
  await button(page, 'Page 1').tap({ position: { x: 500, y: 400 } })
  const line = page.getByRole('group', { name: 'Printed, No. 1' })
  const top = () => line.evaluate((element: HTMLElement) => element.offsetTop)
  const handle = line.getByRole('button', { name: 'Move Printed, No. 1' })
  const before = await top()
  const box = await handle.boundingBox()
  if (!box) throw new Error('No handle')
  await page.mouse.move(box.x + 20, box.y + 20)
  await page.mouse.down()
  await page.mouse.move(box.x + 20, box.y + 120, { steps: 4 })
  await page.mouse.up()
  const dragged = (await top()) - before
  assert.ok(dragged > 90 && dragged < 130, `${dragged}`)
  await handle.press('ArrowUp')
  assert.ok((await top()) < before + dragged)
})

test('a list goes on from the last page of a score that is pages to a score of notes, and back', async () => {
  const { page } = await openApp()
  await keepPages(page, printedPdf(2))
  await toLibrary(page)
  await button(page, 'New list').tap()
  await page.getByLabel('Name of a new list').fill('Lesson')
  await button(page, 'Make').tap()
  await button(page, 'Add Printed').tap()
  await button(page, 'Add Ode to Joy').tap()
  await button(page, 'Read').tap()
  await shows(page, 'Page 1')
  await page.keyboard.press('PageDown')
  await shows(page, 'Page 2')
  await page.keyboard.press('PageDown')
  await page.locator('.systems svg').first().waitFor()
  await page.locator('.list-bar').getByText('2 of 2').waitFor()
  await page.keyboard.press('PageUp')
  // It is left where it was.
  await shows(page, 'Page 2')
})

test(
  'a page made larger with a pinch is drawn as sharp as the screen',
  chromiumOnly('Only Chromium lets a test pinch the screen.'),
  async () => {
    const { page } = await openApp()
    await keepPages(page, printedPdf(2))
    await shows(page, 'Page 1')
    const session = await page.context().newCDPSession(page)
    await session.send('Input.synthesizePinchGesture', {
      x: 400,
      y: 500,
      scaleFactor: 3,
    })
    const over = page.locator('.screen.over canvas[data-drawn]')
    await over.waitFor()
    const { scale, sharpness } = await over.evaluate(
      (canvas: HTMLCanvasElement) => ({
        scale: window.visualViewport?.scale ?? 1,
        sharpness: canvas.width / canvas.clientWidth,
      }),
    )
    assert.ok(scale > 2, `${scale}`)
    assert.ok(Math.abs(sharpness - scale) < 0.05, `${sharpness} at ${scale}`)
  },
)

for (const phone of [PHONE, NARROW_PHONE]) {
  test(`on a phone ${phone.width} wide a book is read, cut, and named with nothing past the screen’s side`, async () => {
    const { page } = await openApp(phone)
    await keepPages(page, THREE_PAGES)
    await shows(page, 'Page 1')
    const isInside = () =>
      page.evaluate(
        () =>
          document.documentElement.scrollWidth <= window.innerWidth &&
          [
            ...document.querySelectorAll(
              '.bar.top > *, .cut > *, .cut-page > header > *',
            ),
          ].every(
            (one) => one.getBoundingClientRect().right <= window.innerWidth,
          ),
      )
    const menu = await openMenu(page)
    assert.ok(await isInside())
    await menu.getByRole('button', { name: 'Cut into pieces' }).tap()
    await button(page, 'Page 1').tap({ position: { x: 200, y: 40 } })
    await page.getByRole('group', { name: 'Finger book, No. 1' }).waitFor()
    assert.ok(await isInside())
  })
}
