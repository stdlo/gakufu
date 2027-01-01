// What the tests of syncing share: browser contexts as devices, a server
// started for the file, and what a device is asked and told.

import assert from 'node:assert/strict'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { after, before, type TestContext } from 'node:test'
import { fileURLToPath } from 'node:url'
import { odeToJoy, type Score } from '@gakufu/core'
import { identityOf, secretOf, type Identity } from '@gakufu/place'
import type {
  BrowserContext,
  BrowserContextOptions,
  Locator,
  Page,
} from 'playwright'
import { randomFrom } from '../../../../packages/pages/test/madePage.ts'
import {
  markAdmin,
  newFolder,
  startOnNode,
  type TestPlace,
} from '../../../../services/place/test/testPlace.ts'
import { address, libraryListed, newContext } from './app.ts'
import { photosOf, standInForReader } from './bookPages.ts'
import {
  chooseInImport,
  madePage,
  pictureOf,
  scannedPdf,
  type ChosenFile,
} from './madeBook.ts'
import { savedScore, storedScore } from './savedScore.ts'

export let place: TestPlace

before(async () => {
  place = await startOnNode()
})

after(() => place?.stop())

// A device: a browser with storage of its own, at the library.
export async function device(
  options: BrowserContextOptions = {},
): Promise<Page> {
  const page = await (await newContext(options)).newPage()
  await page.goto(address)
  await libraryListed(page)
  return page
}

export const options = (page: Page) =>
  page.getByRole('button', { name: 'Options' })

export async function openPanel(page: Page): Promise<void> {
  await options(page).click()
  await page
    .getByRole('button', { name: /^(Turn on syncing|Syncing)$/ })
    .click()
}

// Names the server to sync with, the test's own unless another is given, in
// the panel, whose own is filled in.
export async function nameServer(
  page: Page,
  server = place.address,
): Promise<void> {
  await page.getByText('Another server').click()
  await page.getByLabel('Address').fill(server)
}

export async function closePanel(page: Page): Promise<void> {
  await page.locator('#place').getByRole('button', { name: 'Close' }).click()
}

export const inPanel = (page: Page, words: string) =>
  page.locator('#place').getByText(words)

// How syncing stands, in Options.
export const syncLine = (page: Page, words: RegExp) =>
  page.locator('[data-setting="place"]').filter({ hasText: words })

// What the foot of the library says is wrong with syncing.
export const footSays = (page: Page, words: string) =>
  page.locator('footer').getByText(words)

// Has the device sync until Options says that everything is synced.
export async function synced(page: Page): Promise<void> {
  await options(page).click()
  await syncedUntil(page, () => syncLine(page, /Synced\./).isVisible())
  await page.keyboard.press('Escape')
}

// Brings an invite code, and resolves with the 24 words that are then
// shown.
export async function bringCode(page: Page, code: string): Promise<string[]> {
  await page.getByLabel('Invite code').fill(code)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.locator('.words-to-save li').nth(23).waitFor()
  return page.locator('.words-to-save li').allInnerTexts()
}

// Types the words that are asked for of those shown, and goes on.
export async function typeAsked(page: Page, words: string[]): Promise<void> {
  const labels = page.locator('.words-asked label')
  assert.equal(await labels.count(), 3)
  for (const label of await labels.all()) {
    const number = Number((await label.innerText()).replace(/\D+/g, ''))
    await label.locator('input').fill(words[number - 1] ?? '')
  }
  await page.getByRole('button', { name: 'Start syncing' }).click()
}

// Turns syncing on as a new person, and resolves with the 24 words.
export async function startKeeping(
  page: Page,
  server = place,
): Promise<string> {
  await openPanel(page)
  await nameServer(page, server.address)
  const words = await bringCode(page, await server.invite())
  await typeAsked(page, words)
  await inPanel(page, 'Synced.').waitFor()
  await closePanel(page)
  return words.join(' ')
}

export async function getBack(
  page: Page,
  words: string,
  server = place,
): Promise<void> {
  await openPanel(page)
  await page.getByRole('button', { name: 'Type the words' }).click()
  await nameServer(page, server.address)
  await page.getByLabel('The 24 words').fill(words)
  await page.getByRole('button', { name: 'Start syncing' }).click()
  await inPanel(page, 'Synced.').waitFor()
  await closePanel(page)
}

// Stops syncing, in the open panel, which asks once whether to.
export async function stopSyncing(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Stop syncing' }).click()
  await page.getByRole('button', { name: 'Yes, stop' }).click()
  await page.getByLabel('Invite code').waitFor()
}

// Who the person is that the words bring back.
export async function personOf(words: string): Promise<Identity> {
  return identityOf(await secretOf(words))
}

export async function makeScore(page: Page, title: string): Promise<void> {
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByLabel('Title').fill(title)
  await page.getByLabel('Instrument').selectOption('recorder')
  await page.getByLabel('Measures').fill('2')
  await page.getByRole('button', { name: 'Make a score' }).click()
  await page.locator('.systems svg').first().waitFor()
}

export async function toLibrary(page: Page): Promise<void> {
  await page.evaluate(() => {
    location.hash = '#/'
  })
  await libraryListed(page)
}

// The row of a score or a song by its whole title, right after which the row
// says what it is.
export const row = (page: Page, title: string) =>
  page.getByRole('listitem').filter({
    has: page.getByRole('link', {
      name: new RegExp(`^${title} ?(Recorder|Piano|Song)`),
    }),
  })

// Has the device sync until the place has the score or the song as the
// device has it.
export async function kept(page: Page, title: string): Promise<void> {
  const mark = row(page, title).getByRole('img', { name: 'Synced' })
  await syncedUntil(page, () => mark.isVisible())
}

// Waits until the place has the score as the device has it, with the device
// told nothing: for a test of when the app syncs by itself.
export async function keptByItself(page: Page, title: string): Promise<void> {
  await row(page, title).getByRole('img', { name: 'Synced' }).waitFor()
}

// The first note of an event of the first measure, the first unless another
// is asked for.
export function firstNoteOf(score: Score, event = 0): string {
  const [voice] = score.parts[0]?.staves[0]?.measures[0]?.voices ?? []
  const [note] = voice?.events[event]?.notes ?? []
  return `${note?.step}${note?.octave}`
}

// The first note of a score as the device has it saved.
export async function firstNote(page: Page, title: string): Promise<string> {
  return firstNoteOf(await savedScore(page, title))
}

// Empties everything the browser keeps for the app, as clearing its data
// does, and opens the app again. The app is left first, as a library that is
// open in a page isn't deleted until the page lets go of it.
export async function clearStorage(page: Page): Promise<void> {
  await page.goto(new URL('icon.svg', address).href)
  await page.evaluate(async () => {
    localStorage.clear()
    for (const { name } of await indexedDB.databases()) {
      if (!name) continue
      await new Promise((resolve) => {
        indexedDB.deleteDatabase(name).onsuccess = resolve
      })
    }
  })
  await page.goto(address)
  await libraryListed(page)
}

// Every request a device's pages make from now on.
export function requestsOf(context: BrowserContext) {
  const made: { origin: string; path: string; method: string; body: string }[] =
    []
  context.on('request', (request) => {
    const { origin, pathname } = new URL(request.url())
    const body = request.postDataBuffer()?.toString('latin1') ?? ''
    made.push({ origin, path: pathname, method: request.method(), body })
  })
  return made
}

// Holds every score a device sends to the test's place until `release`,
// as a slow network does, and resolves `held` once the first is held.
export async function holdSends(context: BrowserContext) {
  const gate = Promise.withResolvers<void>()
  const first = Promise.withResolvers<void>()
  await context.route(`${place.address}/v1/library/*`, async (route) => {
    if (route.request().method() !== 'GET') {
      first.resolve()
      await gate.promise
    }
    // A send that was given up meanwhile has nothing to go on with.
    await route.continue().catch(() => undefined)
  })
  return { held: first.promise, release: gate.resolve }
}

// What the library has stored for a score, besides the score: when it was
// last changed, the place's revision that syncing has noted for it, and the
// newer one that waits for it, if one does.
export function stored(
  page: Page,
  title: string,
): Promise<{ updated: number; rev?: number; waiting?: number }> {
  return page.evaluate(
    (wanted) =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('gakufu')
        request.onsuccess = () => {
          const read = request.result.transaction(['scores', 'noted'])
          const scores = read.objectStore('scores').getAll()
          const notes = read.objectStore('noted').getAll()
          read.oncomplete = () => {
            const found = scores.result.find(({ title }) => title === wanted)
            if (!found) return reject(new Error(`No score ${wanted}`))
            const noted = notes.result.find(({ id }) => id === found.id)
            const { rev, waiting } = noted ?? {}
            resolve({ updated: found.updated, rev, waiting })
          }
        }
      }),
    title,
  )
}

// Fails unless the library's list has every stored score as its record is:
// its title, when it was last changed, its mark, its measures, and whether
// it is deleted.
export async function assertListed(page: Page): Promise<void> {
  const { records, listed } = await page.evaluate(
    () =>
      new Promise<{ records: unknown[]; listed: unknown[] }>((resolve) => {
        const request = indexedDB.open('gakufu')
        request.onsuccess = () => {
          const read = request.result.transaction(['scores', 'listed'])
          const scores = read.objectStore('scores').getAll()
          const list = read.objectStore('listed').getAll()
          read.oncomplete = () => {
            request.result.close()
            resolve({
              records: scores.result.map(({ score, ...record }) => ({
                ...record,
                instruments: score.parts.map(
                  (part: { instrument: string }) => part.instrument,
                ),
                measures: score.measures.length,
              })),
              listed: list.result,
            })
          }
        }
      }),
  )
  assert.ok(records.length > 0)
  assert.deepEqual(listed, records)
}

// Asks `isSo` again and again until it answers yes. It is for what a page
// answers in its own time, as its storage and its locks do: Playwright's
// `waitForFunction` takes a promise for a yes. It rests between two askings, or
// a question that is answered at once would let nothing else in this process
// run, the test's time limit with it.
export async function until(isSo: () => Promise<boolean>): Promise<void> {
  while (!(await isSo())) await new Promise((next) => setTimeout(next, 20))
}

// Has a device sync until something is so. By itself the app syncs three
// seconds after a change, and a minute after one while a score is open:
// no test but those of that timing waits it out. The device is told that
// its network is back, which syncs at once, and again for a change that
// was still being stored the first time.
export async function syncedUntil(
  page: Page,
  isSo: () => Promise<boolean>,
): Promise<void> {
  await until(async () => {
    if (await isSo()) return true
    await askNow(page)
    await turnsOver(page)
    return isSo()
  })
}

// Has a device sync until it has noted a revision of the place's for a
// score.
export async function atRev(
  page: Page,
  title: string,
  rev: number,
): Promise<void> {
  await syncedUntil(page, async () => (await stored(page, title)).rev === rev)
}

// Waits until syncing has noted as many scores as `count`, at the place's
// revision `rev` where one is given.
export async function notedCount(
  page: Page,
  count: number,
  rev?: number,
): Promise<void> {
  const revs = () =>
    page.evaluate(
      () =>
        new Promise<(number | undefined)[]>((resolve) => {
          const request = indexedDB.open('gakufu')
          request.onsuccess = () => {
            const notes = request.result
              .transaction('noted')
              .objectStore('noted')
              .getAll()
            notes.onsuccess = () => {
              request.result.close()
              resolve(notes.result.map((noted) => noted.rev))
            }
          }
        }),
    )
  await syncedUntil(page, async () => {
    const noted = await revs()
    return (
      noted.filter((one) => rev === undefined || one === rev).length === count
    )
  })
}

// The names of the locks the tabs of a page's browser hold, and of those
// they wait for.
export function locks(
  page: Page,
): Promise<{ held: string[]; pending: string[] }> {
  return page.evaluate(async () => {
    const { held = [], pending = [] } = await navigator.locks.query()
    return {
      held: held.map(({ name }) => name ?? ''),
      pending: pending.map(({ name }) => name ?? ''),
    }
  })
}

// The lock that gives a tab its turn to sync, and the start of the name of
// one that an open score has.
export const TURN = 'gakufu-place'

export const OPEN = 'gakufu-open-'

// Tells the device that its network is back, which has it sync at once.
export function askNow(page: Page): Promise<boolean> {
  return page.evaluate(() => window.dispatchEvent(new Event('online')))
}

// Brings on the sync that is due a few seconds after a change, by the
// page's own clock, which the test has installed.
export async function syncDue(page: Page): Promise<void> {
  await page.clock.fastForward(4000)
}

// Waits until no tab of the page's browser has the turn to sync, or waits
// for it.
export async function turnsOver(page: Page): Promise<void> {
  await until(async () => {
    const { held, pending } = await locks(page)
    return ![...held, ...pending].includes(TURN)
  })
}

export async function openScore(page: Page, title: string): Promise<void> {
  await page.getByRole('link', { name: new RegExp(`^${title}`) }).click()
  await page.locator('.systems svg').first().waitFor()
}

// Writes one note over the first of the open score, and goes back to the
// library.
export async function writeFirstNote(
  page: Page,
  letter: string,
): Promise<void> {
  for (const key of ['e', 'Home', 'n', letter]) await page.keyboard.press(key)
  await toLibrary(page)
}

// Makes a list of scores, from the library, and stays at the list's page.
export async function makeList(
  page: Page,
  name: string,
  titles: string[],
): Promise<void> {
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.locator('#new-score').getByText('List', { exact: true }).click()
  await page.getByLabel('Name', { exact: true }).fill(name)
  await page.getByRole('button', { name: 'Make a list', exact: true }).click()
  for (const title of titles) {
    await page.getByRole('button', { name: `Add ${title}` }).click()
    await page
      .getByRole('button', { name: `Move ${title}`, exact: true })
      .waitFor()
  }
}

export async function deleteScore(page: Page, title: string): Promise<void> {
  await page.getByRole('button', { name: `More for ${title}` }).click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await page.getByText(`Deleted “${title}”.`).waitFor()
}

export const TONES = fileURLToPath(
  new URL(
    '../../../../packages/soundfont/test/fixtures/tones.sf2',
    import.meta.url,
  ),
)

// Has the pages of a book taken, up to where they are to be kept.
export async function chooseToKeep(
  page: Page,
  files: ChosenFile | ChosenFile[],
): Promise<void> {
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await chooseInImport(page, files)
  await page.getByRole('button', { name: 'Keep the pages' }).click()
}

// Keeps a file as a score that is pages, which is opened, and goes back to the
// library.
export async function keepBook(
  page: Page,
  file: ChosenFile | ChosenFile[],
): Promise<void> {
  await chooseToKeep(page, file)
  await keepChosen(page)
}

// Keeps them, and goes back to the library once the book is open.
export async function keepChosen(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Keep', exact: true }).click()
  await page.getByRole('img', { name: /^Pages? 1/ }).waitFor()
  await toLibrary(page)
}

export const bookRow = (page: Page, title: string) =>
  page.getByRole('listitem').filter({
    has: page.getByRole('link', { name: new RegExp(`^${title}`) }),
  })

// The row of a piece within the row of its book, which leaves out the book's
// name.
export const pieceRow = (page: Page, name: string) =>
  page.locator('li.book li').filter({
    has: page.getByRole('link', { name: new RegExp(`^${name}`) }),
  })

export const isSynced = (row: Locator) =>
  row.getByRole('img', { name: 'Synced' }).waitFor()

export const bookSynced = (page: Page, title: string) =>
  isSynced(bookRow(page, title))

// Has the row of a book that was cut show its pieces.
export const unfoldBook = (page: Page, name: string) =>
  page.locator('li.book summary').filter({ hasText: name }).click()

export async function chooseFor(
  page: Page,
  title: string,
  choice: string,
): Promise<void> {
  await page.getByRole('button', { name: `More for ${title}` }).click()
  await page.getByRole('menuitem', { name: choice, exact: true }).click()
}

export const openBook = (page: Page, title: string) =>
  page.getByRole('link', { name: new RegExp(`^${title}`) }).click()

// Resolves once a page of the open book is in sight and drawn.
export const drawn = (page: Page, number: number) =>
  page
    .getByRole('img', { name: new RegExp(`^Pages? ([12], )*${number}\\b`) })
    .locator('canvas[data-drawn]')
    .first()
    .waitFor()

export const scan = (pages: number) =>
  scannedPdf(
    Array.from({ length: pages }, (_, index) =>
      madePage({ seed: index + 1, staves: 4 }),
    ),
  )

// Writes a line across the open page with the mouse, that far down it.
export async function writeLine(page: Page, down: number): Promise<void> {
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 }
  await page.mouse.move(width * 0.4, height * down)
  await page.mouse.down()
  await page.mouse.move(width * 0.5, height * down + 8, { steps: 4 })
  await page.mouse.move(width * 0.6, height * down, { steps: 4 })
  await page.mouse.up()
}

// The lines written on every page here, each by its id, once there are so many.
export async function linesWhen(page: Page, count: number): Promise<number[]> {
  for (;;) {
    const lines = await everyOf<{ stroke?: { id: number } }>(page, 'marks')
    const ids = lines.flatMap(({ stroke }) => stroke?.id ?? [])
    if (ids.length === count) return ids
  }
}

// Every record of one of the library's stores.
export function everyOf<Stored>(page: Page, store: string): Promise<Stored[]> {
  return page.evaluate(
    (name) =>
      new Promise((resolve) => {
        const request = indexedDB.open('gakufu')
        request.onsuccess = () => {
          const read = request.result.transaction(name)
          const all = read.objectStore(name).getAll()
          all.onsuccess = () => {
            request.result.close()
            resolve(all.result)
          }
        }
      }),
    store,
  )
}

// The key of every record of one of them.
export function everyKeyOf(page: Page, store: string): Promise<unknown[][]> {
  return page.evaluate(
    (name) =>
      new Promise((resolve) => {
        const request = indexedDB.open('gakufu')
        request.onsuccess = () => {
          const read = request.result.transaction(name)
          const all = read.objectStore(name).getAllKeys()
          all.onsuccess = () => {
            request.result.close()
            resolve(all.result.filter((key) => Array.isArray(key)))
          }
        }
      }),
    store,
  )
}

// Has all that is written on pages here sent, which on an open page waits up to
// a minute by itself, and waits until the place has it.
export async function sendAll(page: Page): Promise<void> {
  await askNow(page)
  await sentAll(page)
}

// Waits until the place has all that is written on pages here.
export async function sentAll(page: Page): Promise<void> {
  await until(async () => {
    const besides = await everyOf<{
      id: string
      kind: string
      written: string
    }>(page, 'besides')
    const noted = await everyOf<{ id: string; holds?: string }>(page, 'noted')
    return besides
      .filter(({ kind }) => kind === 'marks')
      .every(({ id, written }) =>
        noted.some((one) => one.id === id && one.holds === written),
      )
  })
}

// The lines of a page as every device sends them, put on the pages of the only
// book here with those numbers.
export function writeOnPages(page: Page, numbers: number[]): Promise<void> {
  return page.evaluate(
    (all) =>
      new Promise((resolve) => {
        const request = indexedDB.open('gakufu')
        request.onsuccess = () => {
          const storing = request.result.transaction(
            ['books', 'marks', 'besides'],
            'readwrite',
          )
          const books = storing.objectStore('books').getAll()
          books.onsuccess = () => {
            const book: string = books.result[0].id
            for (const page of all) {
              const points = [0.2, 0.2, 0.4, 0.3]
              const stroke = { id: page, ink: 'black', width: 0.002, points }
              storing
                .objectStore('marks')
                .put({ page, count: 1, stroke }, [book, page, page])
              const id = `marks.${book}.${page}`
              const written = `test ${page}`
              const beside = { id, kind: 'marks', of: book, page, files: [] }
              storing
                .objectStore('besides')
                .put({ ...beside, updated: Date.now(), written })
            }
          }
          storing.oncomplete = () => {
            request.result.close()
            resolve()
          }
        }
      }),
    numbers,
  )
}

// Pictures in colour, which are kept as they came, each larger than the file
// that several scanned pages go in.
export const coloured = (pages: number) =>
  Array.from({ length: pages }, (_, index) => {
    const [width, height] = [600, 900]
    const random = randomFrom(index + 1)
    const data = new Uint8ClampedArray(width * height * 4)
    for (let at = 0; at < data.length; at += 4) {
      data.set([170 + 60 * random(), 90 + 60 * random(), 60 * random()], at)
    }
    return pictureOf({ width, height, data }, `Cover ${index + 1}.png`)
  })

// Has a page take its network for one that is paid by the megabyte, or not.
export async function setPaid(page: Page, isPaid: boolean): Promise<void> {
  await page.evaluate((saveData) => {
    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: { type: 'wifi', saveData },
    })
  }, isPaid)
}

// The revision that the only score that is pages was last synced as.
export async function notedRev(page: Page): Promise<number | undefined> {
  const [piece] = await everyOf<{ id: string }>(page, 'pieces')
  const noted = await everyOf<{ id: string; rev?: number }>(page, 'noted')
  return noted.find(({ id }) => id === piece?.id)?.rev
}

// Reads a page of music into a score, whose original it then is. The reader is
// stood in for.
export async function readScan(page: Page): Promise<void> {
  await page.addInitScript(standInForReader)
  await page.reload()
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await chooseInImport(page, await photosOf([[{ top: 120, isLast: true }]]))
  await page.getByRole('button', { name: 'Read the notes' }).click()
  await original(page).waitFor()
}

export const original = (page: Page) =>
  page.getByRole('img', { name: 'Original page 1' })

// Puts the library back as the app left it before anything beside the scores was
// synced, with the page away from the app.
export async function asBeforeBesides(page: Page): Promise<void> {
  await page.goto(new URL('icon.svg', address).href)
  await page.evaluate(async () => {
    const settled = <Result>(request: IDBRequest<Result>) =>
      new Promise<Result>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
    const now = await settled(indexedDB.open('gakufu'))
    const names = [...now.objectStoreNames].filter(
      (name) => name !== 'besides' && name !== 'songs',
    )
    const reading = now.transaction(names)
    const stores = await Promise.all(
      names.map(async (name) => {
        const store = reading.objectStore(name)
        const [keys, values] = await Promise.all([
          settled(store.getAllKeys()),
          settled(store.getAll()),
        ])
        return { name, keyPath: store.keyPath, keys, values }
      }),
    )
    now.close()
    await settled(indexedDB.deleteDatabase('gakufu'))
    const opening = indexedDB.open('gakufu', 14)
    opening.onupgradeneeded = () => {
      for (const { name, keyPath, keys, values } of stores) {
        const store = opening.result.createObjectStore(name, { keyPath })
        for (const [index, value] of values.entries()) {
          if (name === 'listed') delete value.book
          if (keyPath === null) store.put(value, keys[index])
          else store.put(value)
        }
      }
    }
    const before = await settled(opening)
    before.close()
  })
  await page.goto(address)
}

// Has a device's library say that a score was deleted 15 days ago, which
// is longer than one is kept.
export function deletedLongAgo(page: Page, title: string): Promise<void> {
  return page.evaluate(
    (wanted) =>
      new Promise<void>((resolve) => {
        const request = indexedDB.open('gakufu')
        request.onsuccess = () => {
          const write = request.result.transaction(
            ['scores', 'listed'],
            'readwrite',
          )
          for (const name of ['scores', 'listed']) {
            const store = write.objectStore(name)
            const all = store.getAll()
            all.onsuccess = () => {
              const found = all.result.find(({ title }) => title === wanted)
              const deleted = Date.now() - 15 * 24 * 60 * 60 * 1000
              store.put({ ...found, deleted })
            }
          }
          write.oncomplete = () => {
            request.result.close()
            resolve()
          }
        }
      }),
    title,
  )
}

// Leaves a copy of a score, renamed, as a page does that is gone before the
// score is stored.
export function leaveCopy(
  page: Page,
  title: string,
  renamed: string,
): Promise<void> {
  return page.evaluate(
    ([wanted, renamed]) =>
      new Promise<void>((resolve) => {
        const request = indexedDB.open('gakufu')
        request.onsuccess = () => {
          const all = request.result
            .transaction('scores')
            .objectStore('scores')
            .getAll()
          all.onsuccess = () => {
            const found = all.result.find(({ title }) => title === wanted)
            const copy = {
              ...found,
              title: renamed,
              score: { ...found.score, title: renamed },
              updated: Date.now(),
              written: 'a mark of its own',
            }
            localStorage.setItem(
              `gakufu.leaving.${found.id}`,
              JSON.stringify(copy),
            )
            request.result.close()
            resolve()
          }
        }
      }),
    [title, renamed] as const,
  )
}

// The scores of a device's library that a title names, second copies of it
// included.
export function copiesOf(page: Page, title: string): Promise<string[]> {
  return page
    .getByRole('listitem')
    .getByRole('link', { name: new RegExp(`^${title}`) })
    .locator('.title')
    .allTextContents()
}

// Two devices of one person, each with the score at its library, which is
// at the place.
export async function twoWith(
  title: string,
): Promise<{ desk: Page; phone: Page }> {
  const desk = await device()
  const words = await startKeeping(desk)
  await makeScore(desk, title)
  await desk.keyboard.press('c')
  await toLibrary(desk)
  await kept(desk, title)
  const phone = await device()
  await getBack(phone, words)
  await kept(phone, title)
  return { desk, phone }
}

// Writes over a score's first note on a device at its library, and waits
// until the place has it.
export async function changeFirstNote(
  page: Page,
  title: string,
  letter: string,
): Promise<void> {
  await openScore(page, title)
  await writeFirstNote(page, letter)
  await kept(page, title)
}

// Waits until the first note a device has stored for a score is `note`.
export function untilFirstNote(
  page: Page,
  title: string,
  note: string,
): Promise<void> {
  return until(async () => firstNoteOf(await storedScore(page, title)) === note)
}

// A server of this test's own, and a device whose person is its admin, marked
// with the command that whoever runs it has.
export async function adminsDevice(
  t: TestContext,
  env: Record<string, string> = {},
  options: BrowserContextOptions = {},
) {
  const folder = await newFolder()
  const file = join(folder, 'place.sqlite')
  const server = await startOnNode(env, file, join(folder, 'files'))
  t.after(async () => {
    await server.stop()
    await rm(folder, { recursive: true })
  })
  const page = await device(options)
  const words = await startKeeping(page, server)
  const { key } = await personOf(words)
  await markAdmin([key], { PLACE_DB: file })
  return { page, server, key, words }
}

export const people = (page: Page) => page.locator('#people')

export const personRow = (page: Page, name: string) =>
  people(page)
    .locator('.people > li')
    .filter({ has: page.locator('summary', { hasText: name }) })

export async function openPeople(page: Page): Promise<void> {
  await openPanel(page)
  await page.getByRole('button', { name: 'People' }).click()
  await people(page).getByText('Everyone together').waitFor()
}

export const features = (page: Page) => page.locator('#features')

// Has a feature on for whom the admin chooses.
export async function tryOut(
  page: Page,
  name: string,
  whom: string,
): Promise<void> {
  await openPanel(page)
  await page.getByRole('button', { name: 'Beta features' }).click()
  const feature = features(page).getByRole('group', { name })
  const isSet = page.waitForResponse(
    (answer) => answer.request().method() === 'PUT' && answer.ok(),
  )
  await feature.getByText(whom, { exact: true }).click()
  await isSet
  await features(page).getByRole('button', { name: 'Close' }).click()
}

// Holds a page's asking the test's place what changed until `release`, and
// resolves `held` once it has asked.
export async function holdAsking(page: Page) {
  const gate = Promise.withResolvers<void>()
  const first = Promise.withResolvers<void>()
  await page.route(
    ({ origin, pathname }) =>
      origin === place.address && pathname === '/v1/library',
    async (route) => {
      if (route.request().method() === 'GET') {
        first.resolve()
        await gate.promise
      }
      await route.continue()
    },
  )
  return { held: first.promise, release: gate.resolve }
}

// Makes what a device keeps of the person as an earlier Gakufu wrote it,
// with the keys and no secret, and where a passkey could stand for the
// words, and opens the app again.
export async function asKeptEarlier(
  page: Page,
  hasPasskey: boolean,
): Promise<void> {
  await page.evaluate(
    (hasPasskey) =>
      new Promise<void>((resolve) => {
        const request = indexedDB.open('gakufu-place')
        request.onsuccess = () => {
          const write = request.result.transaction('identity', 'readwrite')
          const store = write.objectStore('identity')
          const kept = store.get('only')
          kept.onsuccess = () => {
            const { secret: _, ...earlier } = kept.result
            store.put({ ...earlier, name: 'Gakufu', hasPasskey }, 'only')
          }
          write.oncomplete = () => {
            request.result.close()
            resolve()
          }
        }
      }),
    hasPasskey,
  )
  await page.reload()
}

declare global {
  interface Window {
    // What stands in for the camera of a device.
    camera: {
      asked: number
      tracks: MediaStreamTrack[]
      sees: (picture: string) => Promise<void>
    }
  }
}

// Stands in for a device's camera, which sees a blank wall until a picture
// is held up to it, and as a camera does gives one frame after another.
export function standInCamera(): void {
  const wall = document.createElement('canvas')
  wall.width = 640
  wall.height = 480
  const context = wall.getContext('2d')
  if (!context) throw new Error('No canvas')
  let held: HTMLImageElement | undefined
  setInterval(() => {
    context.fillStyle = 'gray'
    context.fillRect(0, 0, wall.width, wall.height)
    if (held) context.drawImage(held, 170, 90, 300, 300)
  }, 100)
  const camera: Window['camera'] = {
    asked: 0,
    tracks: [],
    async sees(picture) {
      const image = new Image()
      image.src = picture
      await image.decode()
      held = image
    },
  }
  window.camera = camera
  Object.defineProperty(MediaDevices.prototype, 'getUserMedia', {
    value: async () => {
      camera.asked += 1
      const stream = wall.captureStream()
      camera.tracks = stream.getTracks()
      return stream
    },
  })
}

// What a device's camera has come to: how often it was asked for, and
// whether it is on.
export const cameraOf = (page: Page) =>
  page.evaluate(() => ({
    asked: window.camera.asked,
    isOn: window.camera.tracks.some(({ readyState }) => readyState === 'live'),
  }))

// Shows a code for a new device, and resolves with its letters.
export async function showCode(page: Page): Promise<string> {
  await openPanel(page)
  await page.getByRole('button', { name: 'Add a device' }).click()
  return page.locator('.shown-letters').innerText()
}

// Opens what a new device scans a code with, or types one.
export async function openScanner(page: Page): Promise<void> {
  await openPanel(page)
  await page.getByRole('button', { name: 'Scan a code' }).click()
}

export async function wordsShown(page: Page): Promise<string> {
  await page.locator('.words-to-save li').nth(23).waitFor()
  return (await page.locator('.words-to-save li').allInnerTexts()).join(' ')
}

// Everything a device's pages say to anyone from now on: each request, with
// its address, its headers, and its body, and each line of the log.
export function saidBy(page: Page): string[] {
  const said: string[] = []
  page.context().on('request', (request) => {
    const body = request.postDataBuffer()?.toString('latin1') ?? ''
    said.push(`${request.url()} ${JSON.stringify(request.headers())} ${body}`)
  })
  page.on('console', (message) => said.push(message.text()))
  return said
}

// Goes on with a code that was read, at a server that is not the usual one.
export async function goOnWithCode(page: Page): Promise<void> {
  await inPanel(page, 'Go on only if the other is yours.').waitFor()
  await inPanel(page, new URL(place.address).host).waitFor()
  await page.getByRole('button', { name: 'Start syncing' }).click()
}

// Types the letters of a code on a device whose camera there is none of. That
// there is none is said first, which moves what stands under it.
export async function typeCode(page: Page, letters: string): Promise<void> {
  await openScanner(page)
  await inPanel(page, 'The camera can’t be used. Type the code.').waitFor()
  await nameServer(page)
  await page.getByLabel('Or type the code').fill(letters)
  await page.getByRole('button', { name: 'Start syncing' }).click()
}

// Stores as many scores as `count` in a device's library, each the same
// music under a title and an id of its own.
export async function storeScores(page: Page, count: number): Promise<void> {
  await page.evaluate(
    ([music, count]) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('gakufu')
        request.onsuccess = () => {
          const stores = ['scores', 'listed']
          const write = request.result.transaction(stores, 'readwrite')
          const scores = write.objectStore('scores')
          const listed = write.objectStore('listed')
          for (let number = 1; number <= count; number += 1) {
            const id = `study-${number}`
            const title = `Study ${number}`
            const score = { ...music, id, title }
            const updated = Date.now()
            scores.put({ id, title, updated, score })
            const shown = { instruments: ['piano'], measures: 16 }
            listed.put({ id, title, updated, ...shown })
          }
          write.oncomplete = () => resolve()
          write.onabort = () => reject(write.error)
        }
      }),
    [odeToJoy(), count] as const,
  )
}

// Suspends a tab, as the browser does, at the moment its sync has a
// score's lock to replace the score, the first time it does. The page's
// root says when it is there. It hears nothing more until the window is
// told to wake, and then of the lock it was given before it hears what
// became of that lock.
export async function suspendWhileReplacing(page: Page): Promise<void> {
  await page.evaluate(() => {
    const request = navigator.locks.request.bind(navigator.locks)
    const woken = new Promise<void>((wake) => {
      window.addEventListener('wake', () => wake(), { once: true })
    })
    let isSuspended = false
    Object.defineProperty(navigator.locks, 'request', {
      value(
        name: string,
        options: LockOptions,
        callback: (lock: Lock | null) => unknown,
      ) {
        if (!name.startsWith('gakufu-open-') || isSuspended) {
          return request(name, options, callback)
        }
        isSuspended = true
        const begun = Promise.withResolvers<void>()
        const asked = request(name, options, async (lock) => {
          document.documentElement.dataset.suspended = 'yes'
          await woken
          begun.resolve()
          return callback(lock)
        })
        asked.catch(() => undefined)
        return begun.promise.then(() => asked)
      },
    })
  })
}
