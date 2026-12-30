// Books kept as their own pages, from a PDF or photos: taking them, and reading
// them on a music stand. How one is cut is in `cutting.test.ts`.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromiumOnly } from '@gakufu/test-browser'
import type { Locator, Page } from 'playwright'
import { address, newContext } from './app.ts'
import {
  madePage,
  photoOf,
  pictureOf,
  printedPdf,
  scannedPdf,
} from './madeBook.ts'
import type { ChosenFile } from './madeBook.ts'
import { keptOf } from './savedScore.ts'
import { countScreenLocks, holds } from './screenLocks.ts'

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
  await button(page, 'Bring in').tap()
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
  await button(page, 'Bring in').waitFor()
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

// How light the paper of the page in sight is, from 0 to 255: most of a page is
// paper.
function paperOf(page: Page): Promise<number> {
  return page.evaluate(() => {
    const canvases = document.querySelectorAll<HTMLCanvasElement>(
      '.pages > .screen:not([aria-hidden="true"]) canvas',
    )
    const canvas = [...canvases].at(-1)
    if (!canvas) throw new Error('No page')
    const { width, height } = canvas
    const context = new OffscreenCanvas(width, height).getContext('2d')
    if (!context) throw new Error('No context')
    context.drawImage(canvas, 0, 0)
    const { data } = context.getImageData(0, 0, width, height)
    const light = data.filter((_, at) => at % 4 === 1).toSorted()
    return light[Math.floor(light.length / 2)] ?? 0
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
  await page.getByText(/^Taking page \d of 3…$/).waitFor()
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

test('the screen is kept on while the pages of a book are taken, and no longer', async () => {
  const { page } = await openApp()
  await page.evaluate(countScreenLocks)
  await chooseFiles(page, THREE_PAGES)
  await page.getByText(/^Taking page \d of 3…$/).waitFor()
  await holds(page, 1)
  await button(page, 'Keep').waitFor()
  await holds(page, 0)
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

// How each page of the book that is stored is turned, if it was cleaned, and
// whether it is shown as it was.
function turns(page: Page): Promise<unknown> {
  return page.evaluate(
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
                  (one: { cleaned?: { turn: number }; asItWas?: boolean }) =>
                    one.asItWas
                      ? `${one.cleaned?.turn} as it was`
                      : one.cleaned?.turn,
                ),
              ),
            )
          request.result.close()
        }
      }),
  )
}

async function turnPage(menu: Locator, name: string): Promise<void> {
  await menu.getByRole('button', { name, exact: true }).tap()
  await menu.getByText('Cleaning it again…').waitFor()
  await menu.getByText('Cleaning it again…').waitFor({ state: 'detached' })
}

test('a page that came upside down is turned the right way up, and one press turns it a quarter', async () => {
  const { page } = await openApp()
  await keepPages(page, [
    photoOf(madePage({ space: 9 }), 'one.png'),
    photoOf(madePage({ space: 9, seed: 2 }), 'two.png', { slant: 178 }),
  ])
  assert.deepEqual(await turns(page), [0, 2])
  await turnPage(await openMenu(page), 'Page 1')
  assert.deepEqual(await turns(page), [1, 2])
})

test('a picture in colour that came on its side is turned, and stays in colour', async () => {
  const { page } = await openApp()
  const [width, height] = [900, 600]
  const cover = {
    width,
    height,
    data: new Uint8ClampedArray(width * height * 4),
  }
  for (let at = 0; at < width * height; at += 1) {
    const [x, y] = [at % width, Math.floor(at / width)]
    const colour = [
      158 + 90 * Math.sin(x / 40),
      98 + 80 * Math.cos(y / 50),
      60 + 60 * Math.sin((x + y) / 70),
    ]
    cover.data.set([...colour, 255], at * 4)
  }
  await keepPages(page, pictureOf(cover, 'cover.png'))
  assert.deepEqual(await turns(page), [undefined])
  await turnPage(await openMenu(page), 'Page 1')
  assert.deepEqual(await turns(page), ['1 as it was'])
  const canvas = inSight(page).locator('canvas')
  const looks = () =>
    canvas.evaluate((shown: HTMLCanvasElement) => {
      const small = new OffscreenCanvas(1, 1)
      const context = small.getContext('2d')
      context?.drawImage(shown, 0, 0, 1, 1)
      const [red = 0, , blue = 0] = context?.getImageData(0, 0, 1, 1).data ?? []
      return { isUpright: shown.height > shown.width, warmth: red - blue }
    })
  await until(async () => (await looks()).isUpright)
  assert.ok((await looks()).warmth > 40)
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
    'Close',
    'Cut into pieces',
    'Duplicate',
    'Export PDF',
    'Help',
    'Help (F1)',
    'Options',
    'Options',
    'Read',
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
    await button(page, 'Bring in').waitFor()
  }
  await deleteAndWait('Copy of Printed')
  await until(async () => (await stored(page)).pieces === 1)
  assert.deepEqual(await stored(page), { books: 1, bookBytes: 1, pieces: 1 })
  await deleteAndWait('Printed')
  await until(async () => (await stored(page)).books === 0)
  assert.deepEqual(await stored(page), { books: 0, bookBytes: 0, pieces: 0 })
})

// Deletes a score from its menu in the library.
async function deleteRow(page: Page, title: string): Promise<void> {
  await button(page, `More for ${title}`).tap()
  await page.getByRole('menuitem', { name: 'Delete' }).tap()
  await deletedRow(page, title).waitFor()
}

function deletedRow(page: Page, title: string): Locator {
  return page.getByRole('listitem').filter({ hasText: `Deleted “${title}”.` })
}

test('a score that is pages is deleted for good from its row, and the pages of its book go at once with the last score that is there or can be put back', async () => {
  const { page, errors } = await openApp()
  await keepPages(page, printedPdf(2))
  const id = decodeURIComponent(page.url().split('/').at(-1) ?? '')
  await (await openMenu(page)).getByRole('button', { name: 'Duplicate' }).tap()
  await page.waitForFunction(() => document.title.startsWith('Copy of'))
  await toLibrary(page)
  await deleteRow(page, 'Copy of Printed')
  await deleteRow(page, 'Printed')
  const all = page.getByRole('listitem').filter({ hasText: /^All \d deleted/ })
  await all.getByText('All 2 deleted scores').waitFor()

  const copy = deletedRow(page, 'Copy of Printed')
  await copy.getByRole('button', { name: 'Delete for good' }).tap()
  await copy.getByRole('button', { name: 'Yes, delete' }).tap()
  await copy.waitFor({ state: 'detached' })
  assert.deepEqual(await stored(page), { books: 1, bookBytes: 1, pieces: 1 })
  await deletedRow(page, 'Printed').getByRole('button', { name: 'Undo' }).tap()
  await openRow(page, 'Printed')
  await shows(page, 'Page 1')

  await toLibrary(page)
  await deleteRow(page, 'Printed')
  await deleteRow(page, 'Ode to Joy')
  await all.getByRole('button', { name: 'Delete for good' }).tap()
  await all.getByRole('button', { name: 'Yes, delete all' }).tap()
  await all.waitFor({ state: 'detached' })
  assert.deepEqual(await stored(page), { books: 0, bookBytes: 0, pieces: 0 })
  assert.deepEqual(await keptOf(page, id), [])
  assert.deepEqual(errors, [])
})

test('a book that was begun and never kept is cleared as the library opens a day later, though nothing was deleted', async () => {
  const { page } = await openApp()
  await chooseFiles(page, printedPdf(2))
  await button(page, 'Keep').waitFor()
  // The tab ends with no word to the page, which would drop the book.
  const later = await page.context().newPage()
  await page.close({ runBeforeUnload: false })
  await later.goto(address)
  await later.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  assert.deepEqual(await stored(later), { books: 1, bookBytes: 1, pieces: 0 })
  await later.clock.setFixedTime(Date.now() + 25 * 60 * 60 * 1000)
  await later.reload()
  await until(async () => (await stored(later)).books === 0)
  assert.deepEqual(await stored(later), { books: 0, bookBytes: 0, pieces: 0 })
})

// Everything the library holds, each record with its key, the bytes of pages as
// how many they are. With `before` it is first put back in a library as the app
// left it before scores had slashes.
function everything(page: Page, before = false): Promise<unknown> {
  return page.evaluate(async (before) => {
    type Held = { name: string; keyPath: string | null; records: unknown[][] }
    const settled = <Result>(request: IDBRequest<Result>) =>
      new Promise<Result>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
    const database = await settled(indexedDB.open('gakufu'))
    const stores = [...database.objectStoreNames]
    const transaction = database.transaction(stores)
    const held: Held[] = await Promise.all(
      stores.map(async (name) => {
        const store = transaction.objectStore(name)
        const [keys, values] = await Promise.all([
          settled(store.getAllKeys()),
          settled(store.getAll()),
        ])
        const records = keys.map((key, index) => [key, values[index]])
        return { name, keyPath: store.keyPath as string | null, records }
      }),
    )
    database.close()
    if (before) {
      await settled(indexedDB.deleteDatabase('gakufu'))
      const opening = indexedDB.open('gakufu', 11)
      opening.onupgradeneeded = () => {
        for (const { name, keyPath, records } of held) {
          const store = opening.result.createObjectStore(name, { keyPath })
          for (const [key, value] of records) {
            const old = structuredClone(value) as {
              score?: { schemaVersion: number }
            }
            if (old.score) old.score.schemaVersion = 6
            if (keyPath === null) store.put(old, key as IDBValidKey)
            else store.put(old)
          }
        }
      }
      ;(await settled(opening)).close()
    }
    return JSON.parse(
      JSON.stringify(held, (_, value: unknown) =>
        value instanceof ArrayBuffer ? value.byteLength : value,
      ),
    ) as unknown
  }, before)
}

test('a library with a book in it from before scores had slashes opens with every score, every page, and every list as it was', async () => {
  const { page, errors } = await openApp()
  await keepPages(page, printedPdf(2))
  await (await openMenu(page)).getByRole('button', { name: 'Duplicate' }).tap()
  await page.waitForFunction(() => document.title.startsWith('Copy of'))
  await toLibrary(page)
  await deleteRow(page, 'Copy of Printed')
  await button(page, 'New list').tap()
  await page.getByLabel('Name of a new list').fill('Evening')
  await button(page, 'Make').tap()
  await button(page, 'Add Printed').tap()
  await button(page, 'Move Printed').waitFor()

  await page.goto(new URL('icon.svg', address).href)
  const before = await everything(page, true)
  await toLibrary(page)
  await page.getByRole('link', { name: /Ode to Joy/ }).tap()
  await page.locator('.systems svg').first().waitFor()
  await openRow(page, 'Printed')
  await shows(page, 'Page 1')
  await page.goto(new URL('icon.svg', address).href)
  assert.deepEqual(await everything(page), before)
  assert.deepEqual(errors, [])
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
  test(`on a phone ${phone.width} wide a book is read and named with nothing past the screen’s side`, async () => {
    const { page } = await openApp(phone)
    await keepPages(page, THREE_PAGES)
    await shows(page, 'Page 1')
    const isInside = () =>
      page.evaluate(
        () =>
          document.documentElement.scrollWidth <= window.innerWidth &&
          [...document.querySelectorAll('.bar.top > *')].every(
            (one) => one.getBoundingClientRect().right <= window.innerWidth,
          ),
      )
    await openMenu(page)
    assert.ok(await isInside())
  })
}
