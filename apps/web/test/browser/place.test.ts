// Syncing, with two browser contexts as two devices and a server started
// for the test.

import assert from 'node:assert/strict'
import { mkdtemp, readdir, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test, type TestContext } from 'node:test'
import { fileURLToPath } from 'node:url'
import { odeToJoy, type Score } from '@gakufu/core'
import {
  identityOf,
  placeOf,
  roomAt,
  secretOf,
  type Identity,
} from '@gakufu/place'
import { chromiumOnly } from '@gakufu/test-browser'
import type {
  BrowserContext,
  BrowserContextOptions,
  Locator,
  Page,
} from 'playwright'
import { randomFrom } from '../../../../packages/pages/test/madePage.ts'
import { seal } from '../../../../packages/place/src/sealing.ts'
import {
  markAdmin,
  newFolder,
  someoneAt,
  startOnNode,
  type TestPlace,
} from '../../../../services/place/test/testPlace.ts'
import { address, newContext } from './app.ts'
import {
  linkTo,
  minuetPages,
  minuetScore,
  openSample,
  openSounds,
  stopClockIn,
} from './editorPage.ts'
import { BOOK, photosOf, standInForReader } from './bookPages.ts'
import {
  madePage,
  pictureOf,
  printedPdf,
  scannedPdf,
  type ChosenFile,
} from './madeBook.ts'
import {
  fingerOn,
  openApp as openPhone,
  openSample as openSampleOn,
} from './phonePage.ts'
import { keptOf, savedScore, storedScore } from './savedScore.ts'
import { deleteForGood, emptyTrash, inTrash, openTrash } from './trash.ts'

let place: TestPlace

before(async () => {
  place = await startOnNode()
})

after(() => place?.stop())

// A device: a browser with storage of its own, at the library.
async function device(options: BrowserContextOptions = {}): Promise<Page> {
  const page = await (await newContext(options)).newPage()
  await page.goto(address)
  await page.getByRole('heading', { name: 'Gakufu' }).waitFor()
  return page
}

const options = (page: Page) => page.getByRole('button', { name: 'Options' })

async function openPanel(page: Page): Promise<void> {
  await options(page).click()
  await page
    .getByRole('button', { name: /^(Turn on syncing|Syncing)$/ })
    .click()
}

// Names the server to sync with, the test's own unless another is given, in
// the panel, whose own is filled in.
async function nameServer(page: Page, server = place.address): Promise<void> {
  await page.getByText('Another server').click()
  await page.getByLabel('Address').fill(server)
}

async function closePanel(page: Page): Promise<void> {
  await page.locator('#place').getByRole('button', { name: 'Close' }).click()
}

const inPanel = (page: Page, words: string) =>
  page.locator('#place').getByText(words)

// How syncing stands, in Options.
const syncLine = (page: Page, words: RegExp) =>
  page.locator('[data-setting="place"]').filter({ hasText: words })

// What the foot of the library says is wrong with syncing.
const footSays = (page: Page, words: string) =>
  page.locator('footer').getByText(words)

// Has the device sync until Options says that everything is synced.
async function synced(page: Page): Promise<void> {
  await options(page).click()
  await syncedUntil(page, () => syncLine(page, /Synced\./).isVisible())
  await page.keyboard.press('Escape')
}

// Brings an invite code, and resolves with the 24 words that are then
// shown.
async function bringCode(page: Page, code: string): Promise<string[]> {
  await page.getByLabel('Invite code').fill(code)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.locator('.words-to-save li').nth(23).waitFor()
  return page.locator('.words-to-save li').allInnerTexts()
}

// Types the words that are asked for of those shown, and goes on.
async function typeAsked(page: Page, words: string[]): Promise<void> {
  const labels = page.locator('.words-asked label')
  assert.equal(await labels.count(), 3)
  for (const label of await labels.all()) {
    const number = Number((await label.innerText()).replace(/\D+/g, ''))
    await label.locator('input').fill(words[number - 1] ?? '')
  }
  await page.getByRole('button', { name: 'Start syncing' }).click()
}

// Turns syncing on as a new person, and resolves with the 24 words.
async function startKeeping(page: Page, server = place): Promise<string> {
  await openPanel(page)
  await nameServer(page, server.address)
  const words = await bringCode(page, await server.invite())
  await typeAsked(page, words)
  await inPanel(page, 'Synced.').waitFor()
  await closePanel(page)
  return words.join(' ')
}

async function getBack(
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
async function stopSyncing(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Stop syncing' }).click()
  await page.getByRole('button', { name: 'Yes, stop' }).click()
  await page.getByLabel('Invite code').waitFor()
}

// Who the person is that the words bring back.
async function personOf(words: string): Promise<Identity> {
  return identityOf(await secretOf(words))
}

async function makeScore(page: Page, title: string): Promise<void> {
  await page.getByRole('button', { name: 'New score' }).click()
  await page.getByLabel('Title').fill(title)
  await page.getByLabel('Instrument').selectOption('recorder')
  await page.getByLabel('Measures').fill('2')
  await page.getByRole('button', { name: 'Make a score' }).click()
  await page.locator('.systems svg').first().waitFor()
}

async function toLibrary(page: Page): Promise<void> {
  await page.evaluate(() => {
    location.hash = '#/'
  })
  await page.getByRole('heading', { name: 'Gakufu' }).waitFor()
}

// The row of a score or a song by its whole title, right after which the row
// says what it is.
const row = (page: Page, title: string) =>
  page.getByRole('listitem').filter({
    has: page.getByRole('link', {
      name: new RegExp(`^${title} ?(Recorder|Piano|Song)`),
    }),
  })

// Has the device sync until the place has the score or the song as the
// device has it.
async function kept(page: Page, title: string): Promise<void> {
  const mark = row(page, title).getByRole('img', { name: 'Synced' })
  await syncedUntil(page, () => mark.isVisible())
}

// The first note of an event of the first measure, the first unless another
// is asked for.
function firstNoteOf(score: Score, event = 0): string {
  const [voice] = score.parts[0]?.staves[0]?.measures[0]?.voices ?? []
  const [note] = voice?.events[event]?.notes ?? []
  return `${note?.step}${note?.octave}`
}

// The first note of a score as the device has it saved.
async function firstNote(page: Page, title: string): Promise<string> {
  return firstNoteOf(await savedScore(page, title))
}

// Empties everything the browser keeps for the app, as clearing its data
// does, and opens the app again.
async function clearStorage(page: Page): Promise<void> {
  await page.evaluate(async () => {
    localStorage.clear()
    for (const { name } of await indexedDB.databases()) {
      if (!name) continue
      await new Promise((resolve) => {
        indexedDB.deleteDatabase(name).onsuccess = resolve
      })
    }
  })
  await page.reload()
  await page.getByRole('heading', { name: 'Gakufu' }).waitFor()
}

// Every request a device's pages make from now on.
function requestsOf(context: BrowserContext) {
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
async function holdSends(context: BrowserContext) {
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
function stored(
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
async function assertListed(page: Page): Promise<void> {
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
async function until(isSo: () => Promise<boolean>): Promise<void> {
  while (!(await isSo())) await new Promise((next) => setTimeout(next, 20))
}

// Has a device sync until something is so. By itself the app syncs three
// seconds after a change, and a minute after one while a score is open:
// no test but those of that timing waits it out. The device is told that
// its network is back, which syncs at once, and again for a change that
// was still being stored the first time.
async function syncedUntil(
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
async function atRev(page: Page, title: string, rev: number): Promise<void> {
  await syncedUntil(page, async () => (await stored(page, title)).rev === rev)
}

// Waits until syncing has noted as many scores as `count`, at the place's
// revision `rev` where one is given.
async function notedCount(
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
function locks(page: Page): Promise<{ held: string[]; pending: string[] }> {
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
const TURN = 'gakufu-place'
const OPEN = 'gakufu-open-'

// Tells the device that its network is back, which has it sync at once.
function askNow(page: Page): Promise<boolean> {
  return page.evaluate(() => window.dispatchEvent(new Event('online')))
}

// Brings on the sync that is due a few seconds after a change, by the
// page's own clock, which the test has installed.
async function syncDue(page: Page): Promise<void> {
  await page.clock.fastForward(4000)
}

// Waits until no tab of the page's browser has the turn to sync, or waits
// for it.
async function turnsOver(page: Page): Promise<void> {
  await until(async () => {
    const { held, pending } = await locks(page)
    return ![...held, ...pending].includes(TURN)
  })
}

async function openScore(page: Page, title: string): Promise<void> {
  await page.getByRole('link', { name: new RegExp(`^${title}`) }).click()
  await page.locator('.systems svg').first().waitFor()
}

// Writes one note over the first of the open score, and goes back to the
// library.
async function writeFirstNote(page: Page, letter: string): Promise<void> {
  for (const key of ['e', 'Home', 'n', letter]) await page.keyboard.press(key)
  await toLibrary(page)
}

// Makes a list of scores, from the library, and stays at the list's page.
async function makeList(
  page: Page,
  name: string,
  titles: string[],
): Promise<void> {
  await page.getByRole('button', { name: 'New list' }).click()
  await page.getByLabel('Name of a new list').fill(name)
  await page.getByRole('button', { name: 'Make', exact: true }).click()
  for (const title of titles) {
    await page.getByRole('button', { name: `Add ${title}` }).click()
    await page
      .getByRole('button', { name: `Move ${title}`, exact: true })
      .waitFor()
  }
}

async function deleteScore(page: Page, title: string): Promise<void> {
  await page.getByRole('button', { name: `More for ${title}` }).click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await page.getByText(`Deleted “${title}”.`).waitFor()
}

test('with no place chosen the app asks no other host for anything, and fetches nothing of what keeps scores at one', async () => {
  const context = await newContext()
  const made = requestsOf(context)
  const page = await context.newPage()
  await page.goto(address)
  await page.getByRole('link', { name: /Ode to Joy/ }).click()
  await page.locator('.systems svg').first().waitFor()
  await page.keyboard.press('e')
  await page.keyboard.press('n')
  await page.keyboard.press('g')
  await toLibrary(page)
  await page.getByRole('button', { name: 'Options' }).click()
  await page.getByRole('button', { name: 'Turn on syncing' }).waitFor()

  assert.deepEqual(
    made.filter(({ origin }) => origin !== new URL(address).origin),
    [],
  )
  assert.deepEqual(
    made
      .map(({ path }) => path)
      .filter((path) => path.includes('/later/place/')),
    [],
  )
})

test('syncing starts only once some of the words shown are typed back, and the server is asked nothing but about itself and the code before', async () => {
  const page = await device()
  const made = requestsOf(page.context())
  await openPanel(page)
  await nameServer(page)
  const words = await bringCode(page, await place.invite())
  await typeAsked(
    page,
    words.map((word) => (word === 'zoo' ? 'zone' : 'zoo')),
  )
  await page.getByRole('alert').getByText('Not the words shown.').waitFor()

  assert.equal(
    await page.evaluate(() => localStorage.getItem('gakufu.place')),
    null,
  )
  assert.deepEqual(
    made
      .filter(({ origin }) => origin === place.address)
      .map(({ path }) => path),
    ['/v1/place', '/v1/invite'],
  )
  await typeAsked(page, words)
  await inPanel(page, 'Synced.').waitFor()
})

test('the owner’s server is filled in, out of the way, and asked for a code only once one is typed', async () => {
  const page = await device()
  const made = requestsOf(page.context())
  const server = 'https://place.gakufu.workers.dev'
  await page.route(`${server}/**`, (route) =>
    route.fulfill({
      status: route.request().method() === 'POST' ? 403 : 200,
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: { protocol: 1, address: server, reason: 'usedInvite' },
    }),
  )
  await openPanel(page)
  assert.equal(await page.getByLabel('Address').isVisible(), false)
  const asked = () => made.filter(({ origin }) => origin === server)
  await page.getByLabel('Invite code').fill('AB1D-0FGH')
  await page.getByRole('button', { name: 'Next' }).click()
  await page
    .getByRole('alert')
    .getByText('A code has 16 letters and digits.')
    .waitFor()
  assert.deepEqual(asked(), [])

  await page.getByLabel('Invite code').fill('ab1d 0fgh 2345 6789')
  await page.getByRole('button', { name: 'Next' }).click()
  await page
    .getByRole('alert')
    .getByText('This code was used. Used it yourself? Type the words.')
    .waitFor()
  assert.deepEqual(
    asked().map(({ path, body }) => [path, body]),
    [
      ['/v1/place', ''],
      ['/v1/invite', 'AB1D0FGH23456789'],
    ],
  )
  await page.getByText('Another server').click()
  assert.equal(await page.getByLabel('Address').inputValue(), server)
})

test('another server that was named, and a code, stay as typed once the server is folded away', async () => {
  const page = await device()
  await openPanel(page)
  await page.getByLabel('Invite code').fill('a code')
  await nameServer(page)
  const fold = page.locator('#place details')
  const folded = fold.evaluate(
    (details) =>
      new Promise((resolve) => {
        details.addEventListener('toggle', () => {
          if (!details.hasAttribute('open')) resolve(undefined)
        })
      }),
  )
  await page.getByText('Another server').click()
  await folded
  assert.equal(await page.getByLabel('Address').inputValue(), place.address)
  assert.equal(await page.getByLabel('Invite code').inputValue(), 'a code')
})

test('a score made on one device is on the other, one edited on both while apart becomes two, and the words bring everything back to a cleared browser', async () => {
  const desk = await device()
  const sent = requestsOf(desk.context())
  const words = await startKeeping(desk)
  await makeScore(desk, 'Aria')
  await desk.keyboard.press('c')
  await toLibrary(desk)
  await kept(desk, 'Aria')

  const phone = await device()
  await getBack(phone, words)
  await kept(phone, 'Aria')
  assert.equal(await firstNote(phone, 'Aria'), 'C6')
  // It is dated when it was written, not when it came.
  assert.deepEqual(await stored(phone, 'Aria'), await stored(desk, 'Aria'))

  // Apart: the phone has no network while both change the first note.
  await phone.context().setOffline(true)
  await desk.getByRole('link', { name: /Aria/ }).click()
  await desk.locator('.systems svg').first().waitFor()
  for (const key of ['e', 'Home', 'n', 'g']) await desk.keyboard.press(key)
  await toLibrary(desk)
  await kept(desk, 'Aria')

  await phone.getByRole('link', { name: /Aria/ }).click()
  await phone.locator('.systems svg').first().waitFor()
  for (const key of ['e', 'Home', 'n', 'a']) await phone.keyboard.press(key)
  await toLibrary(phone)
  await phone.getByText('Not synced yet. Waiting for the network.').waitFor()
  assert.equal(await firstNote(phone, 'Aria'), 'A5')

  await phone.context().setOffline(false)
  const both = phone.getByText(
    'Changed on two devices. Both are kept: delete one.',
  )
  await syncedUntil(phone, () => both.isVisible())
  await kept(phone, 'Aria')
  await kept(phone, 'Aria \\(from another device\\)')
  assert.equal(await firstNote(phone, 'Aria'), 'A5')
  assert.equal(await firstNote(phone, 'Aria (from another device)'), 'G5')

  await desk.reload()
  await kept(desk, 'Aria \\(from another device\\)')
  assert.equal(await firstNote(desk, 'Aria'), 'A5')
  assert.equal(await firstNote(desk, 'Aria (from another device)'), 'G5')
  for (const page of [desk, phone]) await assertListed(page)

  await clearStorage(phone)
  assert.equal(await row(phone, 'Aria').count(), 0)
  await getBack(phone, words)
  await kept(phone, 'Aria')
  await kept(phone, 'Aria \\(from another device\\)')
  assert.equal(await firstNote(phone, 'Aria'), 'A5')
  assert.equal(await firstNote(phone, 'Aria (from another device)'), 'G5')

  // With a place chosen the desk talked to the app's host and the place's
  // alone, and the place was sent nothing it could read.
  assert.deepEqual(
    [...new Set(sent.map(({ origin }) => origin))].toSorted(),
    [new URL(address).origin, place.address].toSorted(),
  )
  const toPlace = sent.filter(({ origin }) => origin === place.address)
  assert.equal(
    toPlace.some(({ body }) => body.length > 0),
    true,
  )
  assert.deepEqual(
    toPlace.filter(({ body }) => /Aria|gakufu|recorder/i.test(body)),
    [],
  )
})

const TONES = fileURLToPath(
  new URL(
    '../../../../packages/soundfont/test/fixtures/tones.sf2',
    import.meta.url,
  ),
)

test('a score played in an imported sound has the sound’s name on another device, which says the soundfont is not there, and the file is sent to no place', async () => {
  const desk = await device()
  const words = await startKeeping(desk)
  await makeScore(desk, 'Aria')
  await desk.keyboard.press('c')
  const sent = requestsOf(desk.context())
  await openSounds(desk)
  await desk.locator('input[accept=".sf2,.sf3"]').setInputFiles(TONES)
  await desk.getByRole('button', { name: 'Pluck', exact: true }).click()
  await desk.getByRole('button', { name: 'Pluck, Test tones' }).waitFor()
  await desk.getByRole('button', { name: 'Close' }).click()
  await toLibrary(desk)
  await kept(desk, 'Aria')
  const { size } = await stat(TONES)
  const sizes = sent.map(({ body }) => body.length)
  assert.ok(Math.max(...sizes) > 0)
  assert.ok(sizes.reduce((sum, length) => sum + length, 0) < size)

  const phone = await device()
  await getBack(phone, words)
  await kept(phone, 'Aria')
  await openScore(phone, 'Aria')
  await openSounds(phone)
  await phone
    .getByRole('button', { name: 'Pluck, Not in this browser' })
    .waitFor()
  await phone.getByRole('button', { name: 'Close' }).click()
  await phone.getByRole('button', { name: 'Play', exact: true }).click()
  await phone
    .getByText('An imported sound isn’t here. The app’s own plays.')
    .waitFor()
})

test('with a place chosen, a note typed is kept by a reload right after it, and the place is then told of it', async () => {
  const desk = await device()
  const words = await startKeeping(desk)
  await makeScore(desk, 'Aria')
  await desk.keyboard.press('c')
  await toLibrary(desk)
  await kept(desk, 'Aria')

  await openScore(desk, 'Aria')
  for (const key of ['e', 'Home', 'n', 'g']) await desk.keyboard.press(key)
  await desk.reload()
  await desk.locator('.systems svg').first().waitFor()
  assert.equal(firstNoteOf(await storedScore(desk, 'Aria')), 'G5')

  await toLibrary(desk)
  await kept(desk, 'Aria')
  const phone = await device()
  await getBack(phone, words)
  await kept(phone, 'Aria')
  assert.equal(firstNoteOf(await storedScore(phone, 'Aria')), 'G5')
})

test('with a place chosen, a note typed is kept when its tab is closed right after it, and the place is told of it when the app is next open', async () => {
  const desk = await device()
  const words = await startKeeping(desk)
  await makeScore(desk, 'Aria')
  await toLibrary(desk)
  await kept(desk, 'Aria')
  await openScore(desk, 'Aria')
  await desk.keyboard.press('g')
  await desk.close()

  const again = await desk.context().newPage()
  await again.goto(address)
  assert.equal(firstNoteOf(await storedScore(again, 'Aria')), 'G5')
  await kept(again, 'Aria')
  const phone = await device()
  await getBack(phone, words)
  await kept(phone, 'Aria')
  assert.equal(firstNoteOf(await storedScore(phone, 'Aria')), 'G5')
})

test('with a place chosen, a note typed is kept by a reload though another tab is at work on the library’s storage', async () => {
  const desk = await device()
  await startKeeping(desk)
  await makeScore(desk, 'Aria')
  await toLibrary(desk)
  await kept(desk, 'Aria')
  await openScore(desk, 'Aria')

  // The second tab keeps the storage at work, as a sync of a large library
  // does, until it is told to end.
  const second = await desk.context().newPage()
  await second.goto(address)
  await kept(second, 'Aria')
  await second.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let isEnding = false
        window.addEventListener('end', () => (isEnding = true), { once: true })
        const request = indexedDB.open('gakufu')
        request.onsuccess = () => {
          const scores = request.result
            .transaction('scores', 'readwrite')
            .objectStore('scores')
          const goOn = () => {
            resolve()
            if (!isEnding) scores.count().onsuccess = goOn
          }
          goOn()
        }
      }),
  )
  await desk.keyboard.press('g')
  await desk.reload()
  await second.evaluate(() => window.dispatchEvent(new Event('end')))
  await desk.locator('.systems svg').first().waitFor()
  assert.equal(firstNoteOf(await storedScore(desk, 'Aria')), 'G5')
  await toLibrary(desk)
  await kept(desk, 'Aria')
  assert.deepEqual(
    await desk.evaluate(() =>
      Object.keys(localStorage).filter((key) => key.includes('leaving')),
    ),
    [],
  )
  await assertListed(desk)
})

test('a list keeps its scores when another device deletes one: it is out of the list until it is put back there, and what a score is read in the list as stays until it is closed', async () => {
  const desk = await device()
  const words = await startKeeping(desk)
  for (const title of ['Aria', 'Bourrée']) {
    await makeScore(desk, title)
    await desk.keyboard.press('c')
    await toLibrary(desk)
    await kept(desk, title)
  }
  const phone = await device()
  await getBack(phone, words)
  await kept(phone, 'Aria')
  await kept(phone, 'Bourrée')

  await makeList(desk, 'Evening', ['Aria', 'Bourrée'])
  const inList = (title: string) =>
    desk.getByRole('button', { name: `Move ${title}`, exact: true })
  const syncDesk = () =>
    desk.evaluate(() => window.dispatchEvent(new Event('online')))
  // Deletes Aria on the phone, and waits until the place has been told.
  const deleteAria = async () => {
    const { rev = 0 } = await stored(phone, 'Aria')
    await deleteScore(phone, 'Aria')
    await atRev(phone, 'Aria', rev + 1)
  }

  // Its page shows what comes and goes while it is open.
  await inList('Bourrée').waitFor()
  await deleteAria()
  await syncDesk()
  await inList('Aria').waitFor({ state: 'detached' })
  await inList('Bourrée').waitFor()
  await phone.getByRole('button', { name: 'Undo' }).click()
  await kept(phone, 'Aria')
  await syncDesk()
  await inList('Aria').waitFor()
  assert.deepEqual(await desk.locator('ol.rows .title').allTextContents(), [
    'Aria',
    'Bourrée',
  ])

  // Read in the list, a score is held open as one opened by itself is.
  await desk.getByRole('button', { name: 'Read', exact: true }).click()
  await desk.locator('.list-bar').getByText('1 of 2').waitFor()
  await desk.locator('.systems svg').first().waitFor()
  await deleteAria()
  const second = await desk.context().newPage()
  await second.goto(address)
  await second
    .getByText('Not synced yet. A change waits for the open score.')
    .waitFor()
  await second.getByRole('link', { name: /^Aria/ }).waitFor()
  await second.close()

  await toLibrary(desk)
  await openTrash(desk)
  await inTrash(desk, 'Aria').waitFor()
  await desk
    .getByRole('link', { name: /^Evening/ })
    .getByText('1 score')
    .waitFor()
  await assertListed(desk)
})

// Has the pages of a book taken, up to where they are to be kept.
async function chooseToKeep(
  page: Page,
  files: ChosenFile | ChosenFile[],
): Promise<void> {
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await page.getByRole('button', { name: 'Import PDF' }).click()
  await page.getByLabel('PDF or photos').setInputFiles(files)
  await page.getByRole('button', { name: 'Keep as pages' }).click()
}

// Keeps a file as a score that is pages, which is opened, and goes back to the
// library.
async function keepBook(
  page: Page,
  file: ChosenFile | ChosenFile[],
): Promise<void> {
  await chooseToKeep(page, file)
  await keepChosen(page)
}

// Keeps them, and goes back to the library once the book is open.
async function keepChosen(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Keep', exact: true }).click()
  await page.getByRole('img', { name: /^Pages? 1/ }).waitFor()
  await toLibrary(page)
}

const bookRow = (page: Page, title: string) =>
  page.getByRole('listitem').filter({
    has: page.getByRole('link', { name: new RegExp(`^${title}`) }),
  })

// The row of a piece within the row of its book, which leaves out the book's
// name.
const pieceRow = (page: Page, name: string) =>
  page.locator('li.book li').filter({
    has: page.getByRole('link', { name: new RegExp(`^${name}`) }),
  })

const isSynced = (row: Locator) =>
  row.getByRole('img', { name: 'Synced' }).waitFor()

const bookSynced = (page: Page, title: string) => isSynced(bookRow(page, title))

// Has the row of a book that was cut show its pieces.
const unfoldBook = (page: Page, name: string) =>
  page.locator('li.book summary').filter({ hasText: name }).click()

async function chooseFor(
  page: Page,
  title: string,
  choice: string,
): Promise<void> {
  await page.getByRole('button', { name: `More for ${title}` }).click()
  await page.getByRole('menuitem', { name: choice, exact: true }).click()
}

test('the pages of a book, or of all in a list, are kept on a device ahead, and are taken off it alone, to come again as they are opened', async () => {
  const desk = await device()
  const words = await startKeeping(desk)
  await keepBook(desk, await scan(2))
  await bookSynced(desk, 'Finger book')
  const phone = await device()
  await getBack(phone, words)
  const isAway = bookRow(phone, 'Finger book').getByText('Not on this device')
  await isAway.waitFor()
  await openPanel(phone)
  await phone.getByRole('button', { name: 'Stop syncing' }).click()
  await inPanel(
    phone,
    'Before you stop: “Keep on this device”, in their menu.',
  ).waitFor()
  await closePanel(phone)
  await chooseFor(phone, 'Finger book', 'Keep on this device')
  await isAway.waitFor({ state: 'detached' })

  await chooseFor(desk, 'Finger book', 'Remove from this device')
  await bookRow(desk, 'Finger book').getByText('Not on this device').waitFor()
  // What it came as is on no other device, and stays.
  const keys = await everyKeyOf(desk, 'bookBytes')
  assert.deepEqual([...new Set(keys.map(([, kind]) => kind))], ['pdf'])
  await bookSynced(phone, 'Finger book')
  assert.equal(await isAway.count(), 0)
  await openBook(desk, 'Finger book')
  await drawn(desk, 1)
  await toLibrary(desk)
  await bookRow(desk, 'Finger book')
    .getByText('Not on this device')
    .waitFor({ state: 'detached' })

  await makeList(phone, 'Lesson', ['Finger book'])
  await toLibrary(phone)
  await chooseFor(phone, 'Lesson', 'Remove from this device')
  await isAway.waitFor()
  await chooseFor(phone, 'Lesson', 'Keep on this device')
  await isAway.waitFor({ state: 'detached' })
})

const openBook = (page: Page, title: string) =>
  page.getByRole('link', { name: new RegExp(`^${title}`) }).click()

// Resolves once a page of the open book is in sight and drawn.
const drawn = (page: Page, number: number) =>
  page
    .getByRole('img', { name: new RegExp(`^Pages? ([12], )*${number}\\b`) })
    .locator('canvas[data-drawn]')
    .first()
    .waitFor()

const scan = (pages: number) =>
  scannedPdf(
    Array.from({ length: pages }, (_, index) =>
      madePage({ seed: index + 1, staves: 4 }),
    ),
  )

test('a book that is kept is on the other device at once, with its pages fetched as it is opened, and from then on without a network', async () => {
  const desk = await device()
  const words = await startKeeping(desk)
  await keepBook(desk, await scan(3))
  await bookSynced(desk, 'Finger book')

  const phone = await device()
  await getBack(phone, words)
  await bookSynced(phone, 'Finger book')
  await bookRow(phone, 'Finger book').getByText('Not on this device').waitFor()
  await openBook(phone, 'Finger book')
  await drawn(phone, 1)
  await toLibrary(phone)
  await bookSynced(phone, 'Finger book')
  await phone
    .getByText(/Not on this device|pages here/)
    .waitFor({ state: 'detached' })

  await phone.context().route(`${place.address}/**`, (route) => route.abort())
  await openBook(phone, 'Finger book')
  await drawn(phone, 1)
  await phone.keyboard.press('PageDown')
  await phone.keyboard.press('PageDown')
  await drawn(phone, 3)
})

// Writes a line across the open page with the mouse, that far down it.
async function writeLine(page: Page, down: number): Promise<void> {
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 }
  await page.mouse.move(width * 0.4, height * down)
  await page.mouse.down()
  await page.mouse.move(width * 0.5, height * down + 8, { steps: 4 })
  await page.mouse.move(width * 0.6, height * down, { steps: 4 })
  await page.mouse.up()
}

// The lines written on every page here, each by its id, once there are so many.
async function linesWhen(page: Page, count: number): Promise<number[]> {
  for (;;) {
    const lines = await everyOf<{ stroke?: { id: number } }>(page, 'marks')
    const ids = lines.flatMap(({ stroke }) => stroke?.id ?? [])
    if (ids.length === count) return ids
  }
}

// Every record of one of the library's stores.
function everyOf<Stored>(page: Page, store: string): Promise<Stored[]> {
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
function everyKeyOf(page: Page, store: string): Promise<unknown[][]> {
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
async function sendAll(page: Page): Promise<void> {
  await askNow(page)
  await sentAll(page)
}

// Waits until the place has all that is written on pages here.
async function sentAll(page: Page): Promise<void> {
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

test('lines that two devices wrote on one page while apart are all on both, one that was taken back stays so, and one that was put there again is', async () => {
  const desk = await device()
  const words = await startKeeping(desk)
  await keepBook(desk, await scan(1))
  await bookSynced(desk, 'Finger book')
  const phone = await device()
  await getBack(phone, words)
  for (const page of [desk, phone]) {
    await openBook(page, 'Finger book')
    await drawn(page, 1)
    await page.keyboard.press('w')
  }
  await writeLine(desk, 0.3)
  await linesWhen(desk, 1)
  await sendAll(desk)
  await askNow(phone)
  const [first = 0] = await linesWhen(phone, 1)

  // Apart, the phone writes a line, and the desk writes two, takes back the
  // later and the one that both have, and puts that there again.
  await phone.context().setOffline(true)
  await writeLine(phone, 0.5)
  const ofPhone = await linesWhen(phone, 2)
  await writeLine(desk, 0.7)
  await linesWhen(desk, 2)
  await desk.keyboard.press('Control+z')
  await linesWhen(desk, 1)
  await desk.keyboard.press('Control+z')
  await linesWhen(desk, 0)
  await sendAll(desk)
  await desk.keyboard.press('Control+Shift+z')
  assert.deepEqual(await linesWhen(desk, 1), [first])
  await writeLine(desk, 0.8)
  const ofDesk = await linesWhen(desk, 2)
  await sendAll(desk)

  await phone.context().setOffline(false)
  const both = [...new Set([...ofPhone, ...ofDesk])].toSorted((a, b) => a - b)
  assert.deepEqual(await linesWhen(phone, 3), both)
  await sentAll(phone)
  await askNow(desk)
  assert.deepEqual(await linesWhen(desk, 3), both)
})

// The lines of a page as every device sends them, put on the pages of the only
// book here with those numbers.
function writeOnPages(page: Page, numbers: number[]): Promise<void> {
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

test('two devices with fifty written pages, left open for an hour, send nothing but one question a minute each', async (t) => {
  const MINUTES = 60
  const server = await startOnNode()
  t.after(() => server.stop())
  const desk = await device()
  const words = await startKeeping(desk, server)
  await keepBook(desk, printedPdf(50))
  await bookSynced(desk, 'Printed')
  const pages = Array.from({ length: 50 }, (_, index) => index + 1)
  await writeOnPages(desk, pages)
  await askNow(desk)
  await sentAll(desk)
  const phone = await device()
  await getBack(phone, words, server)
  await chooseFor(phone, 'Printed', 'Keep on this device')
  await linesWhen(phone, 50)
  await bookRow(phone, 'Printed')
    .getByText(/Not on this device|pages here/)
    .waitFor({ state: 'detached' })
  // Both write on one page while apart, so that each has made it one.
  const toServer = `${server.address}/**`
  await phone.context().route(toServer, (route) => route.abort())
  await openBook(phone, 'Printed')
  await drawn(phone, 1)
  await phone.keyboard.press('w')
  await writeLine(phone, 0.3)
  await linesWhen(phone, 51)
  await toLibrary(phone)
  await openBook(desk, 'Printed')
  await drawn(desk, 1)
  await desk.keyboard.press('w')
  await writeLine(desk, 0.6)
  await linesWhen(desk, 51)
  await toLibrary(desk)
  await bookSynced(desk, 'Printed')
  await phone.context().unroute(toServer)
  await askNow(phone)
  await linesWhen(phone, 52)
  await bookSynced(phone, 'Printed')
  await askNow(desk)
  await linesWhen(desk, 52)

  // Nobody touches either from here on. The server and both go by one clock.
  const now = Date.now()
  t.mock.timers.enable({ apis: ['Date'], now })
  const devices = [desk, phone]
  for (const page of devices) {
    await page.clock.install({ time: now })
    // Each opening asks once which files the server lacks, which is no part of
    // what is counted.
    const lacking = page.waitForResponse(`${server.address}/v1/files`)
    await page.reload()
    await lacking
    await bookSynced(page, 'Printed')
    await turnsOver(page)
    await page.clock.pauseAt(now + 60_000)
  }
  t.mock.timers.tick(60_000)
  const { seq } = await placeOf(server.address, await personOf(words)).changes(
    0,
  )
  const made = devices.map((page) => requestsOf(page.context()))
  for (let minute = 0; minute < MINUTES; minute += 1) {
    t.mock.timers.tick(60_000)
    for (const page of devices) {
      const answered = page.waitForResponse((answer) =>
        answer.url().startsWith(server.address),
      )
      await page.clock.fastForward(60_000)
      await answered
      await turnsOver(page)
    }
  }
  for (const ofDevice of made) {
    const asked = ofDevice.filter(({ origin }) => origin === server.address)
    assert.deepEqual(
      asked.map(({ method, path }) => `${method} ${path}`),
      Array.from({ length: MINUTES }, () => 'GET /v1/library'),
    )
  }
  const person = placeOf(server.address, await personOf(words))
  assert.equal((await person.changes(0)).seq, seq)
})

test('a page that could not be fetched is drawn once it has come, though the network was there all the time', async () => {
  const desk = await device()
  const words = await startKeeping(desk)
  await keepBook(desk, await scan(2))
  await bookSynced(desk, 'Finger book')
  const phone = await device()
  await phone.clock.install()
  await getBack(phone, words)
  const isFile = ({ origin, pathname }: URL) =>
    origin === place.address && pathname.startsWith('/v1/files/')
  await phone.context().route(isFile, (route) => route.abort())
  await openBook(phone, 'Finger book')
  const why = phone.getByText('This page isn’t on this device yet.')
  await why.waitFor()
  await phone.context().unroute(isFile)
  // The next time that the page asks what changed.
  await phone.clock.fastForward(61_000)
  await drawn(phone, 1)
  await why.waitFor({ state: 'detached' })
})

test('a device with no room left fetches nothing by itself after it was refused once', async () => {
  const desk = await device()
  const words = await startKeeping(desk)
  await keepBook(desk, await scan(2))
  await bookSynced(desk, 'Finger book')
  const phone = await device()
  await phone.addInitScript(() => {
    const { put } = IDBObjectStore.prototype
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === 'bookBytes') {
        throw new DOMException('No room', 'QuotaExceededError')
      }
      return put.call(this, value, key)
    }
  })
  await phone.reload()
  await getBack(phone, words)
  await chooseFor(phone, 'Finger book', 'Keep on this device')
  await phone
    .getByText('No room for this page here. Remove another book from here.')
    .waitFor()
  const made = requestsOf(phone.context())
  for (let time = 0; time < 5; time += 1) {
    await askNow(phone)
    await turnsOver(phone)
  }
  await phone.waitForTimeout(500)
  assert.equal(
    made.filter(({ path }) => path.startsWith('/v1/files/')).length,
    0,
  )
})

test('what is on this device only, what waits, and what the server can’t be asked are each said as they are', async () => {
  const desk = await device()
  await startKeeping(desk)
  await keepBook(desk, await scan(2))
  await bookSynced(desk, 'Finger book')

  // A page that is turned on a network that is paid for waits, and the book is
  // at the server all the same.
  await setPaid(desk, true)
  await openBook(desk, 'Finger book')
  await drawn(desk, 1)
  await desk.keyboard.press('Escape')
  await options(desk).click()
  assert.equal(
    await desk.getByRole('button', { name: 'Remove from this device' }).count(),
    0,
  )
  await desk.getByRole('button', { name: 'Page 1', exact: true }).click()
  await desk.getByText('Cleaning it again…').waitFor()
  await desk.getByText('Cleaning it again…').waitFor({ state: 'detached' })
  await desk.keyboard.press('Escape')
  await toLibrary(desk)
  const book = bookRow(desk, 'Finger book')
  await book.getByText(/^Waits for Wi-Fi: 0\.\d MB to go\.$/).waitFor()
  assert.equal(await book.getByText('On this device only').count(), 0)
  await options(desk).click()
  await syncLine(desk, /Some pages aren’t synced yet\./).waitFor()
  await desk.keyboard.press('Escape')
  await setPaid(desk, false)
  await askNow(desk)
  await bookSynced(desk, 'Finger book')

  await desk.context().setOffline(true)
  await chooseFor(desk, 'Finger book', 'Remove from this device')
  await book
    .getByText(
      'The server wasn’t reached. Check the network. The pages stay here.',
    )
    .waitFor()
})

test('a page that another device turned comes to the device that took the book by itself', async () => {
  const desk = await device()
  const words = await startKeeping(desk)
  await keepBook(desk, coloured(2))
  await bookSynced(desk, 'Cover 1')
  const phone = await device()
  await getBack(phone, words)
  await openBook(phone, 'Cover 1')
  await drawn(phone, 1)
  await phone.keyboard.press('Escape')
  await options(phone).click()
  await phone.getByRole('button', { name: 'Page 1', exact: true }).click()
  await phone.getByText('Cleaning it again…').waitFor()
  await phone.getByText('Cleaning it again…').waitFor({ state: 'detached' })
  await phone.keyboard.press('Escape')
  await toLibrary(phone)
  await bookSynced(phone, 'Cover 1')
  await askNow(desk)
  await until(async () =>
    (await everyKeyOf(desk, 'bookBytes')).some(
      ([, kind]) => kind === 'cleaned',
    ),
  )
  await desk.context().route(`${place.address}/**`, (route) => route.abort())
  await openBook(desk, 'Cover 1')
  await drawn(desk, 1)
})

test('a file that the server lost is sent again by a device that has it, once that is opened', async (t) => {
  const folder = await newFolder()
  const kept = join(folder, 'files')
  const server = await startOnNode({}, join(folder, 'place.sqlite'), kept)
  t.after(async () => {
    await server.stop()
    await rm(folder, { recursive: true })
  })
  const desk = await device()
  const words = await startKeeping(desk, server)
  await keepBook(desk, await scan(1))
  await bookSynced(desk, 'Finger book')
  for (const part of await readdir(kept)) await rm(join(kept, part))

  const phone = await device()
  await getBack(phone, words, server)
  await openBook(phone, 'Finger book')
  await phone
    .getByText('This page is on the device that took it, not on the server.')
    .waitFor()
  await desk.reload()
  await until(async () => (await readdir(kept)).length > 0)
  await bookSynced(desk, 'Finger book')
  await phone.reload()
  await drawn(phone, 1)
})

test('a book for which there is no room is said to need it before it is kept and in its row, is there to be read, and is synced once a book was deleted for good', async (t) => {
  const small = await startOnNode({ PLACE_PERSON_BYTES: '350000' })
  t.after(() => small.stop())
  const desk = await device()
  await startKeeping(desk, small)
  await keepBook(desk, await scan(1))
  await bookSynced(desk, 'Finger book')
  await chooseToKeep(desk, { ...(await scan(4)), name: 'Large book.pdf' })
  await desk
    .getByText('It is kept on this device only until there is room.')
    .waitFor()
  await keepChosen(desk)

  const large = bookRow(desk, 'Large book')
  await large.getByText('On this device only').waitFor()
  await large
    .getByText(/^Needs .+ of room\. Delete a book you don’t need\.$/)
    .waitFor()
  await openBook(desk, 'Large book')
  await drawn(desk, 1)
  await toLibrary(desk)

  await deleteScore(desk, 'Finger book')
  await deleteForGood(desk, 'Finger book')
  await bookSynced(desk, 'Large book')
  assert.equal(await large.getByText('On this device only').count(), 0)
})

// Pictures in colour, which are kept as they came, each larger than the file
// that several scanned pages go in.
const coloured = (pages: number) =>
  Array.from({ length: pages }, (_, index) => {
    const [width, height] = [600, 900]
    const random = randomFrom(index + 1)
    const data = new Uint8ClampedArray(width * height * 4)
    for (let at = 0; at < data.length; at += 4) {
      data.set([170 + 60 * random(), 90 + 60 * random(), 60 * random()], at)
    }
    return pictureOf({ width, height, data }, `Cover ${index + 1}.png`)
  })

test('a book whose sending broke off is on no other device until the rest of it is sent, which goes on after the file that came', async () => {
  const desk = await device()
  const words = await startKeeping(desk)
  const context = desk.context()
  const made = requestsOf(context)
  const isFile = ({ origin, pathname }: URL) =>
    origin === place.address && pathname.startsWith('/v1/files/')
  const filesPut = () => [
    ...new Set(
      made.flatMap(({ method, path }) =>
        method === 'PUT' && path.startsWith('/v1/files/')
          ? path.split('/').slice(3, 4)
          : [],
      ),
    ),
  ]
  await context.route(isFile, (route) =>
    filesPut().length > 1 ? route.abort() : route.continue(),
  )
  await keepBook(desk, coloured(3))
  await bookRow(desk, 'Cover 1')
    .getByText(/^Syncing: \d+%\.$/)
    .waitFor()
  await until(async () => filesPut().length > 1)
  const [first] = filesPut()
  await desk.close()
  const phone = await device()
  await getBack(phone, words)
  await synced(phone)
  assert.equal(await bookRow(phone, 'Cover 1').count(), 0)

  await context.unroute(isFile)
  made.length = 0
  const later = await context.newPage()
  await later.goto(address)
  await bookSynced(later, 'Cover 1')
  assert.ok(first !== undefined && !filesPut().includes(first))
  await askNow(phone)
  await bookSynced(phone, 'Cover 1')
})

// Has a page take its network for one that is paid by the megabyte, or not.
async function setPaid(page: Page, isPaid: boolean): Promise<void> {
  await page.evaluate((saveData) => {
    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: { type: 'wifi', saveData },
    })
  }, isPaid)
}

test('on a network paid by the megabyte a book waits to be sent, and only the pages in sight and beside them come until the book is asked for', async () => {
  const desk = await device()
  const words = await startKeeping(desk)
  await setPaid(desk, true)
  await keepBook(desk, coloured(6))
  const waits = bookRow(desk, 'Cover 1').getByText(/^Waits for Wi-Fi: /)
  await waits.waitFor()
  await setPaid(desk, false)
  await askNow(desk)
  await bookSynced(desk, 'Cover 1')
  assert.equal(await waits.count(), 0)

  const phone = await device()
  await setPaid(phone, true)
  await getBack(phone, words)
  await openBook(phone, 'Cover 1')
  await drawn(phone, 1)
  await toLibrary(phone)
  const some = bookRow(phone, 'Cover 1').getByText(/\d of 6 pages here/)
  await some.waitFor()
  await chooseFor(phone, 'Cover 1', 'Keep on this device')
  await some.waitFor({ state: 'detached' })
})

test('a book that was cut is on the other device with its pieces in their list, and a piece that is deleted there is no longer one of the book here', async () => {
  const desk = await device()
  const words = await startKeeping(desk)
  await chooseToKeep(desk, await photosOf(BOOK))
  await desk.getByLabel('Title').fill('Studies')
  await desk.getByRole('button', { name: 'Keep', exact: true }).click()
  await desk.getByRole('button', { name: 'Keep 3' }).click()
  await desk
    .getByRole('button', { name: 'Move Studies, No. 3', exact: true })
    .waitFor()
  await toLibrary(desk)
  await unfoldBook(desk, 'Studies')
  await isSynced(pieceRow(desk, 'No. 3'))

  const phone = await device()
  await getBack(phone, words)
  await unfoldBook(phone, 'Studies')
  await isSynced(pieceRow(phone, 'No. 3'))
  assert.equal((await everyOf(phone, 'books')).length, 1)
  await pieceRow(phone, 'No. 2').getByRole('button').click()
  await phone.getByRole('menuitem', { name: 'Delete' }).click()
  await phone.getByText('Deleted “Studies, No. 2”.').waitFor()
  await until(async () => {
    await askNow(desk)
    return (await pieceRow(desk, 'No. 2').count()) === 0
  })
  await isSynced(pieceRow(desk, 'No. 1'))
})

test('a page that is turned on one device is turned on the other', async () => {
  const desk = await device()
  const words = await startKeeping(desk)
  await keepBook(desk, await scan(1))
  await bookSynced(desk, 'Finger book')
  const phone = await device()
  await getBack(phone, words)
  await openBook(phone, 'Finger book')
  await drawn(phone, 1)
  // The four staves of the page are half as wide again as they are high, and
  // about as wide once they are turned.
  const isTurned = (page: Page) =>
    page
      .getByRole('img', { name: 'Page 1', exact: true })
      .locator('canvas[data-drawn]')
      .first()
      .evaluate(
        ({ clientWidth, clientHeight }) => clientWidth / clientHeight < 1.2,
      )
  assert.equal(await isTurned(phone), false)

  await openBook(desk, 'Finger book')
  await drawn(desk, 1)
  await desk.keyboard.press('Escape')
  await desk.getByRole('button', { name: 'Options' }).click()
  await desk.getByRole('button', { name: 'Page 1', exact: true }).click()
  await until(() => isTurned(desk))
  await desk.keyboard.press('Escape')
  await toLibrary(desk)
  await bookSynced(desk, 'Finger book')
  await askNow(phone)
  await until(() => isTurned(phone))
})

test('a book deleted for good is gone from the server with its files', async () => {
  const desk = await device()
  const words = await startKeeping(desk)
  await keepBook(desk, await scan(1))
  await bookSynced(desk, 'Finger book')
  const person = await personOf(words)
  const used = async () => (await roomAt(place.address, person))?.used ?? 0
  assert.ok((await used()) > 50_000)
  await deleteScore(desk, 'Finger book')
  await deleteForGood(desk, 'Finger book')
  await until(async () => (await used()) < 5_000)
})

// The revision that the only score that is pages was last synced as.
async function notedRev(page: Page): Promise<number | undefined> {
  const [piece] = await everyOf<{ id: string }>(page, 'pieces')
  const noted = await everyOf<{ id: string; rev?: number }>(page, 'noted')
  return noted.find(({ id }) => id === piece?.id)?.rev
}

test('a line that was written on a book while another device deleted it brings the book back, with the line', async () => {
  const desk = await device()
  const words = await startKeeping(desk)
  await keepBook(desk, await scan(1))
  await bookSynced(desk, 'Finger book')
  const phone = await device()
  await getBack(phone, words)
  await openBook(phone, 'Finger book')
  await drawn(phone, 1)
  await phone.context().setOffline(true)
  await phone.keyboard.press('w')
  await writeLine(phone, 0.3)
  const lines = await linesWhen(phone, 1)
  await deleteScore(desk, 'Finger book')
  await until(async () => (await notedRev(desk)) === 2)

  await phone.context().setOffline(false)
  await toLibrary(phone)
  await bookSynced(phone, 'Finger book')
  await askNow(desk)
  await bookSynced(desk, 'Finger book')
  assert.deepEqual(await linesWhen(desk, 1), lines)
})

// Reads a page of music into a score, whose original it then is. The reader is
// stood in for.
async function readScan(page: Page): Promise<void> {
  await page.addInitScript(standInForReader)
  await page.reload()
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await page.getByRole('button', { name: 'Import PDF' }).click()
  await page
    .getByLabel('PDF or photos')
    .setInputFiles(await photosOf([[{ top: 120, isLast: true }]]))
  await page.getByRole('button', { name: 'Read', exact: true }).click()
  await original(page).waitFor()
}

const original = (page: Page) =>
  page.getByRole('img', { name: 'Original page 1' })

test('the scan beside a score is beside it on the other device, and is gone from there once it is detached', async () => {
  const desk = await device()
  const words = await startKeeping(desk)
  await readScan(desk)
  await toLibrary(desk)
  await kept(desk, 'Studies 1')
  const phone = await device()
  await getBack(phone, words)
  await openScore(phone, 'Studies 1')
  await original(phone).waitFor()
  const [here] = await everyOf<{ pages: Blob[] }>(phone, 'sources')
  assert.equal(here?.pages.length, 1)

  await phone.keyboard.press('e')
  await phone.keyboard.press('Control+k')
  await phone.keyboard.type('remove original')
  await phone.keyboard.press('Enter')
  await until(async () => (await everyOf(phone, 'sources')).length === 0)
  await askNow(phone)
  await syncedUntil(
    desk,
    async () => (await everyOf(desk, 'sources')).length === 0,
  )
})

test('a score whose scan there is no room for is not said to be synced, and says why, and one whose scan is elsewhere has it fetched', async (t) => {
  const small = await startOnNode({ PLACE_PERSON_BYTES: '5000' })
  t.after(() => small.stop())
  const desk = await device()
  await startKeeping(desk, small)
  await readScan(desk)
  await toLibrary(desk)
  const scanned = row(desk, 'Studies 1')
  await scanned.getByText('Its scan is on this device only').waitFor()
  await scanned.getByText(/^Needs .+ of room\./).waitFor()
  await options(desk).click()
  await syncLine(
    desk,
    /Some pages aren’t synced yet\. Their row says why\./,
  ).waitFor()
  await desk.keyboard.press('Escape')
  assert.equal(await scanned.getByRole('img', { name: 'Synced' }).count(), 0)

  const roomy = await device()
  const words = await startKeeping(roomy)
  await readScan(roomy)
  await toLibrary(roomy)
  await kept(roomy, 'Studies 1')
  const phone = await device()
  await getBack(phone, words)
  const away = row(phone, 'Studies 1').getByText(
    'Its scan isn’t on this device',
  )
  await away.waitFor()
  await chooseFor(phone, 'Studies 1', 'Keep on this device')
  await away.waitFor({ state: 'detached' })
  assert.equal((await everyOf(phone, 'sources')).length, 1)
})

// Puts the library back as the app left it before anything beside the scores was
// synced, with the page away from the app.
async function asBeforeBesides(page: Page): Promise<void> {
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

test('a library with a book, a line on it, and a scan from before those were synced has all of them, and so has the other device once it syncs', async () => {
  const desk = await device()
  await keepBook(desk, await scan(1))
  await openBook(desk, 'Finger book')
  await drawn(desk, 1)
  await desk.keyboard.press('w')
  await writeLine(desk, 0.3)
  const lines = await linesWhen(desk, 1)
  await toLibrary(desk)
  await readScan(desk)
  await asBeforeBesides(desk)

  assert.deepEqual(await linesWhen(desk, 1), lines)
  const words = await startKeeping(desk)
  await bookSynced(desk, 'Finger book')
  await kept(desk, 'Studies 1')
  const phone = await device()
  await getBack(phone, words)
  assert.deepEqual(await linesWhen(phone, 1), lines)
  await openScore(phone, 'Studies 1')
  await original(phone).waitFor()
  await toLibrary(phone)
  await openBook(phone, 'Finger book')
  await drawn(phone, 1)
})

test('a song is on the other device with its mark, and open there it takes a change as it is made, which closes a chord that is pressed', async () => {
  const desk = await device()
  const words = await startKeeping(desk)
  await desk.getByRole('button', { name: 'New score' }).click()
  await desk.getByLabel('Title').fill('Paper Kites')
  await desk.getByText('Song', { exact: true }).click()
  await desk.getByRole('button', { name: 'Make a song' }).click()
  await desk
    .getByLabel('Words, chords, and riffs')
    .fill('[Verse]\nG\nPaper kites')
  await toLibrary(desk)
  await kept(desk, 'Paper Kites')

  const phone = await device()
  await getBack(phone, words)
  await kept(phone, 'Paper Kites')
  await phone.clock.install()
  await phone.getByRole('link', { name: /^Paper Kites/ }).click()
  await phone.locator('.song .words').getByText('Paper kites').waitFor()
  await phone.locator('.song .chord').getByText('G').click()
  const pressed = phone.getByRole('dialog', { name: 'Chord' })
  await pressed.waitFor()
  // A change waits for a second after a press, which is over here.
  await phone.clock.fastForward(1000)

  await desk.getByRole('link', { name: /^Paper Kites/ }).click()
  await desk.getByRole('button', { name: 'Up a semitone' }).click()
  await toLibrary(desk)
  await kept(desk, 'Paper Kites')
  await askNow(phone)
  await phone.locator('.song .chord').getByText('Ab').first().waitFor()
  await pressed.waitFor({ state: 'hidden' })
})

test('a deleted score that is put back is not marked as kept before the place has it again', async () => {
  const desk = await device()
  await startKeeping(desk)
  await makeScore(desk, 'Aria')
  await toLibrary(desk)
  await kept(desk, 'Aria')
  await desk.clock.install()
  await desk.reload()
  await kept(desk, 'Aria')
  const { rev = 0 } = await stored(desk, 'Aria')
  await deleteScore(desk, 'Aria')
  await syncDue(desk)
  await until(async () => (await stored(desk, 'Aria')).rev === rev + 1)

  await turnsOver(desk)

  // What the place has is read late from here on, as on a busy machine,
  // until the page is told to go on.
  const sends = await holdSends(desk.context())
  await desk.evaluate(() => {
    const goneOn = new Promise((resolve) =>
      window.addEventListener('go on', resolve, { once: true }),
    )
    const begin = IDBDatabase.prototype.transaction
    IDBDatabase.prototype.transaction = function (stores, mode) {
      const transaction = begin.call(this, stores, mode)
      if (mode === 'readonly' && [...stores].includes('noted')) {
        Object.defineProperty(transaction, 'oncomplete', {
          set(read: () => void) {
            this.addEventListener('complete', () => goneOn.then(read))
          },
        })
      }
      return transaction
    }
  })
  await desk.getByRole('button', { name: 'Undo' }).click()
  await row(desk, 'Aria').waitFor()
  const mark = row(desk, 'Aria').getByRole('img', { name: 'Synced' })
  assert.equal(await mark.count(), 0)
  await desk.evaluate(() => window.dispatchEvent(new Event('go on')))
  await syncDue(desk)
  await sends.held
  assert.equal(await mark.count(), 0)
  sends.release()
  await kept(desk, 'Aria')
  assert.equal((await stored(desk, 'Aria')).rev, rev + 2)
})

// Has a device's library say that a score was deleted 15 days ago, which
// is longer than one is kept.
function deletedLongAgo(page: Page, title: string): Promise<void> {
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

test('a new score whose first write reached the place with its answer lost, and that was then deleted, does not come back after the days it is kept', async () => {
  const desk = await device()
  const words = await startKeeping(desk)
  await turnsOver(desk)
  // The place takes the score, and from then on no answer of its comes.
  let isLosing = false
  const isOfPlace = ({ origin }: URL) => origin === place.address
  await desk.context().route(isOfPlace, async (route) => {
    if (route.request().method() === 'PUT') {
      await route.fetch()
      isLosing = true
    }
    await (isLosing ? route.abort() : route.continue())
  })
  await makeScore(desk, 'Aria')
  await toLibrary(desk)
  await desk.getByText('Not synced yet. Waiting for the network.').waitFor()
  const { id } = await storedScore(desk, 'Aria')
  await makeList(desk, 'Evening', ['Aria'])
  await toLibrary(desk)
  for (const title of ['Aria', 'Jingle Bells']) {
    await deleteScore(desk, title)
    await deletedLongAgo(desk, title)
  }

  // The next start clears what was deleted too long ago: the sample, which
  // no place was sent. The other stays whole, with its place in the list and
  // when it was opened, since another device's edit may yet bring it back.
  await desk.reload()
  await desk.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  await until(() =>
    stored(desk, 'Jingle Bells').then(
      () => false,
      () => true,
    ),
  )
  assert.deepEqual(await keptOf(desk, id), [
    'gakufu.opened',
    'listed',
    'lists',
    'noted',
    'scores',
  ])
  await desk.context().unroute(isOfPlace)
  await askNow(desk)
  await synced(desk)
  assert.equal((await stored(desk, 'Aria')).rev, 2)
  assert.equal(await row(desk, 'Aria').count(), 0)
  const phone = await device()
  await getBack(phone, words)
  assert.equal(await row(phone, 'Aria').count(), 0)
})

test('a score deleted for good with no network is deleted at the place once there is one, by a page opened since, and comes back from nowhere', async () => {
  const desk = await device()
  const words = await startKeeping(desk)
  await makeScore(desk, 'Aria')
  await toLibrary(desk)
  await kept(desk, 'Aria')
  const { id } = await storedScore(desk, 'Aria')
  const phone = await device()
  await getBack(phone, words)
  await row(phone, 'Aria').waitFor()

  const isOfPlace = ({ origin }: URL) => origin === place.address
  await desk.context().route(isOfPlace, (route) => route.abort())
  await deleteScore(desk, 'Aria')
  await deleteForGood(desk, 'Aria')
  assert.deepEqual(await keptOf(desk, id), ['noted'])
  const later = await desk.context().newPage()
  await desk.close()
  await later.goto(address)
  await later.getByText('Waiting for the network.').waitFor()
  await later.context().unroute(isOfPlace)
  await askNow(later)
  await synced(later)

  await askNow(phone)
  await openTrash(phone)
  await inTrash(phone, 'Aria').waitFor()
  await later.reload()
  await synced(later)
  assert.equal(await row(later, 'Aria').count(), 0)

  // The note goes once no other device can put the score back.
  assert.deepEqual(await keptOf(later, id), ['noted'])
  await later.clock.setFixedTime(Date.now() + 15 * 24 * 60 * 60 * 1000)
  await later.reload()
  await later.getByRole('link', { name: /^Ode to Joy/ }).waitFor()
  assert.deepEqual(await keptOf(later, id), [])
})

test('a sample or a linked score stored again after it was deleted for good is a score of its own, and the other device can still put the first one back, whether the place was told of the deletion before or not', async () => {
  const desk = await device()
  const words = await startKeeping(desk)
  await makeScore(desk, 'Aria')
  await toLibrary(desk)
  await openSample(desk, 'Jingle Bells')
  for (const key of ['e', 'ArrowUp']) await desk.keyboard.press(key)
  await toLibrary(desk)
  const { id } = await storedScore(desk, 'Aria')
  const phone = await device()
  for (const title of ['Aria', 'Jingle Bells']) await kept(desk, title)
  await getBack(phone, words)
  for (const title of ['Aria', 'Jingle Bells']) await kept(phone, title)

  // Keeps a score from a link that has the first one's id.
  const keepLinked = async (title: string) => {
    await desk.goto(linkTo({ ...odeToJoy(), id, title }))
    await desk.getByRole('button', { name: 'Keep in my library' }).click()
    await desk
      .getByRole('region', { name: 'From a link' })
      .waitFor({ state: 'detached' })
    await toLibrary(desk)
  }
  const isOfPlace = ({ origin }: URL) => origin === place.address
  await desk.context().route(isOfPlace, (route) => route.abort())
  for (const title of ['Aria', 'Jingle Bells']) await deleteScore(desk, title)
  for (const title of ['Aria', 'Jingle Bells']) await deleteForGood(desk, title)
  await desk.getByRole('button', { name: 'New score' }).click()
  await desk.getByRole('button', { name: 'Jingle Bells' }).click()
  await desk.locator('.systems svg').first().waitFor()
  await toLibrary(desk)
  await keepLinked('Aria, a draft')
  await desk.context().unroute(isOfPlace)
  await askNow(desk)
  await kept(desk, 'Jingle Bells')
  await desk.reload()
  await keepLinked('Aria, a sketch')
  await kept(desk, 'Aria, a sketch')

  await askNow(phone)
  for (const title of ['Aria, a draft', 'Aria, a sketch']) {
    await phone.getByRole('link', { name: title }).waitFor()
  }
  await row(phone, 'Jingle Bells').waitFor()
  await openTrash(phone)
  for (const title of ['Aria', 'Jingle Bells']) {
    await inTrash(phone, title)
      .getByRole('button', { name: 'Put back' })
      .click()
  }
  await row(phone, 'Aria').waitFor()
  await row(phone, 'Jingle Bells').nth(1).waitFor()
})

test('the question whether to empty the trash closes when another device deletes one more, and nothing is deleted then', async () => {
  const desk = await device()
  const words = await startKeeping(desk)
  for (const title of ['Aria', 'Bourrée']) {
    await makeScore(desk, title)
    await toLibrary(desk)
    await kept(desk, title)
  }
  const phone = await device()
  await getBack(phone, words)
  await row(phone, 'Bourrée').waitFor()

  for (const title of ['Aria', 'Ode to Joy']) await deleteScore(desk, title)
  const trash = await openTrash(desk)
  await trash.getByRole('button', { name: 'Empty trash' }).click()
  await trash.getByText('2 things will be gone.').waitFor()
  const { rev = 0 } = await stored(phone, 'Bourrée')
  await deleteScore(phone, 'Bourrée')
  await atRev(phone, 'Bourrée', rev + 1)

  await askNow(desk)
  await trash.getByText('3 things', { exact: true }).waitFor()
  assert.equal(
    await trash.getByRole('button', { name: 'Yes, empty' }).count(),
    0,
  )
  assert.equal(await inTrash(desk).count(), 3)
})

test('a score that one device put back while another emptied its trash without knowing of that is in the library of both', async () => {
  const { desk, phone } = await twoWith('Aria')
  const { rev = 0 } = await stored(desk, 'Aria')
  await deleteScore(desk, 'Aria')
  await atRev(desk, 'Aria', rev + 1)
  await askNow(phone)
  await openTrash(phone)

  const isOfPlace = ({ origin }: URL) => origin === place.address
  await desk.context().route(isOfPlace, (route) => route.abort())
  await inTrash(phone, 'Aria').getByRole('button', { name: 'Put back' }).click()
  await atRev(phone, 'Aria', rev + 2)
  await emptyTrash(desk)
  await inTrash(desk).waitFor({ state: 'detached' })

  await desk.context().unroute(isOfPlace)
  await askNow(desk)
  await kept(desk, 'Aria')
  await askNow(phone)
  await kept(phone, 'Aria')
  assert.equal(await inTrash(phone).count(), 0)
})

// Leaves a copy of a score, renamed, as a page does that is gone before the
// score is stored.
function leaveCopy(page: Page, title: string, renamed: string): Promise<void> {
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

test('a copy a page left that the browser has no room for is not tried again and again, and is stored once there is room', async () => {
  const desk = await device()
  await startKeeping(desk)
  await makeScore(desk, 'Aria')
  await toLibrary(desk)
  await kept(desk, 'Aria')
  await turnsOver(desk)
  await leaveCopy(desk, 'Aria', 'Aria in G')
  // A full browser gives a write up, and says why to its transaction alone.
  await desk.addInitScript(() => {
    const state = { isFull: true, refused: 0 }
    Object.assign(window, { state })
    const { put } = IDBObjectStore.prototype
    IDBObjectStore.prototype.put = function (value, key) {
      const request = put.call(this, value, key)
      if (state.isFull && this.name === 'scores') {
        state.refused += 1
        this.transaction.abort()
      }
      return request
    }
  })
  await desk.reload()
  await row(desk, 'Aria').waitFor()
  await turnsOver(desk)
  const refused = () =>
    desk.evaluate(
      () => (window as unknown as { state: { refused: number } }).state.refused,
    )
  // What follows the first sync asks for the library too, a few times.
  await desk.waitForTimeout(1000)
  const before = await refused()
  assert.ok(before > 0)
  await desk.waitForTimeout(1000)
  assert.equal(await refused(), before)

  await desk.evaluate(() => {
    const { state } = window as unknown as { state: { isFull: boolean } }
    state.isFull = false
  })
  await askNow(desk)
  await kept(desk, 'Aria in G')
  assert.deepEqual(
    await desk.evaluate(() =>
      Object.keys(localStorage).filter((key) => key.includes('leaving')),
    ),
    [],
  )
})

test('a copy a page left that is damaged, or is not a score, holds up neither the library nor another copy', async () => {
  const desk = await device()
  await makeScore(desk, 'Aria')
  await toLibrary(desk)
  await row(desk, 'Aria').waitFor()
  await desk.evaluate(() => {
    localStorage.setItem('gakufu.leaving.a', '{"id":"a","title":')
    localStorage.setItem('gakufu.leaving.b', 'null')
    localStorage.setItem('gakufu.leaving.c', '{"id":"c","title":"C"}')
  })
  await leaveCopy(desk, 'Aria', 'Aria in G')
  await desk.reload()
  await row(desk, 'Aria in G').waitFor()
  await assertListed(desk)
  await openScore(desk, 'Aria in G')
})

test('with a place chosen, the marks of the library and a sync with nothing to send read no score but the samples', async () => {
  const desk = await device()
  await startKeeping(desk)
  await makeScore(desk, 'Aria')
  await toLibrary(desk)
  await kept(desk, 'Aria')
  await turnsOver(desk)
  await desk.evaluate(() => {
    const read: string[] = []
    Object.assign(window, { read })
    const { get, getAll } = IDBObjectStore.prototype
    IDBObjectStore.prototype.get = function (id) {
      if (this.name === 'scores') read.push(String(id))
      return get.call(this, id)
    }
    IDBObjectStore.prototype.getAll = function (...asked) {
      if (this.name === 'scores') read.push('all')
      return getAll.apply(this, asked)
    }
  })
  const asked = desk.waitForResponse(
    (answer) =>
      answer.url().startsWith(`${place.address}/v1/library`) &&
      answer.request().method() === 'GET',
  )
  await desk.evaluate(() => window.dispatchEvent(new Event('online')))
  await asked
  await turnsOver(desk)
  const read = await desk.evaluate(
    () => (window as unknown as { read: string[] }).read,
  )
  assert.deepEqual([...new Set(read)].toSorted(), [
    'sample-guitar-study',
    'sample-jingle-bells',
    'sample-ode-to-joy',
  ])
})

test('a score a newer Gakufu sealed is said to need one: an edit made here stays here and the place keeps the other, while other scores are synced', async () => {
  const desk = await device()
  const words = await startKeeping(desk)
  await makeScore(desk, 'Aria')
  await toLibrary(desk)
  await kept(desk, 'Aria')
  const { id } = await storedScore(desk, 'Aria')

  // Another device, with a newer Gakufu, changes the score.
  const identity = await personOf(words)
  const there = placeOf(place.address, identity)
  const newer = { format: 'gakufu', score: { schemaVersion: 1000 } }
  const body = await seal(
    identity.sealing,
    { id, rev: 2, kind: 'score' },
    `1\n${JSON.stringify(newer)}`,
  )
  await there.write(id, body, 1, false)

  await openScore(desk, 'Aria')
  await desk.keyboard.press('g')
  await toLibrary(desk)
  await makeScore(desk, 'Bourrée')
  await toLibrary(desk)
  await kept(desk, 'Bourrée')
  await desk.getByText('Not synced. Reload for a newer Gakufu.').waitFor()
  assert.equal(await firstNote(desk, 'Aria'), 'G5')
  assert.equal((await stored(desk, 'Aria')).rev, 1)
  assert.deepEqual((await there.read(id))?.body, body)
})

// The scores of a device's library that a title names, second copies of it
// included.
function copiesOf(page: Page, title: string): Promise<string[]> {
  return page
    .getByRole('listitem')
    .getByRole('link', { name: new RegExp(`^${title}`) })
    .locator('.title')
    .allTextContents()
}

// Two devices of one person, each with the score at its library, which is
// at the place.
async function twoWith(title: string): Promise<{ desk: Page; phone: Page }> {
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
async function changeFirstNote(
  page: Page,
  title: string,
  letter: string,
): Promise<void> {
  await openScore(page, title)
  await writeFirstNote(page, letter)
  await kept(page, title)
}

// Waits until the first note a device has stored for a score is `note`.
function untilFirstNote(
  page: Page,
  title: string,
  note: string,
): Promise<void> {
  return until(async () => firstNoteOf(await storedScore(page, title)) === note)
}

test('a score that is open and was not edited there takes another device’s change, whichever tab syncs, and shows it with the same note selected: the next edit is made on it, and there is one score', async () => {
  const { desk, phone } = await twoWith('Aria')
  // The desk has the score open in one tab, with an edit of its own that the
  // place has.
  await openScore(desk, 'Aria')
  for (const key of ['e', 'Home', 'n', 'ArrowRight', 'd'])
    await desk.keyboard.press(key)
  // The note is gone back to, so that the next one is written over it.
  for (const key of ['Escape', 'ArrowLeft', 'ArrowRight']) {
    await desk.keyboard.press(key)
  }
  await atRev(desk, 'Aria', 2)
  await askNow(phone)
  await atRev(phone, 'Aria', 2)
  await turnsOver(desk)
  const drawn = () => desk.locator('.systems').innerHTML()
  const before = await drawn()
  await changeFirstNote(phone, 'Aria', 'g')

  // A second tab of the desk's browser opens, and syncs.
  const second = await desk.context().newPage()
  await second.goto(address)
  await synced(second)
  assert.equal(firstNoteOf(await storedScore(second, 'Aria')), 'G5')
  await until(async () => (await drawn()) !== before)

  // To undo the desk's own edit would take the phone's back with it.
  await desk.keyboard.press('u')
  await desk.getByText('Nothing to undo.').waitFor()
  for (const key of ['n', 'a']) await desk.keyboard.press(key)
  await toLibrary(desk)
  await kept(desk, 'Aria')
  await turnsOver(desk)
  assert.deepEqual(await copiesOf(desk, 'Aria'), ['Aria'])
  const { rev } = await stored(desk, 'Aria')
  assert.equal(rev, 4)
  await askNow(phone)
  await atRev(phone, 'Aria', rev)
  assert.deepEqual(await copiesOf(phone, 'Aria'), ['Aria'])
  for (const page of [desk, phone]) {
    const score = await storedScore(page, 'Aria')
    assert.deepEqual([firstNoteOf(score), firstNoteOf(score, 1)], ['G5', 'A5'])
  }
})

test('a score edited on two devices while each has it open and they are apart becomes two, and each editor keeps its own', async () => {
  const { desk, phone } = await twoWith('Aria')
  await openScore(desk, 'Aria')
  await desk.context().setOffline(true)
  await changeFirstNote(phone, 'Aria', 'g')
  for (const key of ['e', 'Home', 'n', 'a']) await desk.keyboard.press(key)
  await untilFirstNote(desk, 'Aria', 'A5')
  await desk.context().setOffline(false)
  await atRev(desk, 'Aria', 3)
  await toLibrary(desk)
  await desk
    .getByText('Changed on two devices. Both are kept: delete one.')
    .waitFor()
  await kept(desk, 'Aria')
  await kept(desk, 'Aria \\(from another device\\)')
  assert.equal(await firstNote(desk, 'Aria'), 'A5')
  assert.equal(await firstNote(desk, 'Aria (from another device)'), 'G5')

  await askNow(phone)
  await kept(phone, 'Aria \\(from another device\\)')
  assert.equal(await firstNote(phone, 'Aria'), 'A5')
  assert.equal(await firstNote(phone, 'Aria (from another device)'), 'G5')
})

test('a score is opened as another device left it, and as it is here where the place does not answer', async () => {
  const { desk, phone } = await twoWith('Aria')
  await turnsOver(desk)
  await changeFirstNote(phone, 'Aria', 'g')
  assert.equal(firstNoteOf(await storedScore(desk, 'Aria')), 'C6')
  await openScore(desk, 'Aria')
  assert.equal(firstNoteOf(await storedScore(desk, 'Aria')), 'G5')

  await toLibrary(desk)
  await turnsOver(desk)
  await changeFirstNote(phone, 'Aria', 'a')
  const asking = await holdAsking(desk)
  await openScore(desk, 'Aria')
  await asking.held
  assert.equal(firstNoteOf(await storedScore(desk, 'Aria')), 'G5')
  // What the place answers after all is taken while the score is open.
  asking.release()
  await untilFirstNote(desk, 'Aria', 'A5')
})

test('a page in view asks the place once a minute, and when its window gets the focus, and takes what it finds', async () => {
  const { desk, phone } = await twoWith('Aria')
  // Every timer of the page's goes by the test's clock.
  await desk.clock.install()
  await desk.reload()
  await kept(desk, 'Aria')
  await turnsOver(desk)
  await changeFirstNote(phone, 'Aria', 'g')
  assert.equal(firstNoteOf(await storedScore(desk, 'Aria')), 'C6')
  await desk.clock.fastForward(60_000)
  await untilFirstNote(desk, 'Aria', 'G5')

  await changeFirstNote(phone, 'Aria', 'a')
  await turnsOver(desk)
  const focus = () =>
    desk.evaluate(() => window.dispatchEvent(new Event('focus')))
  await desk.clock.fastForward(11_000)
  await focus()
  await untilFirstNote(desk, 'Aria', 'A5')

  // With nothing changed a minute costs one request, and so does a window
  // that gets the focus twice.
  await turnsOver(desk)
  const made = requestsOf(desk.context())
  const toPlace = () =>
    made.filter(({ origin }) => origin === place.address).length
  const asked = () =>
    desk.waitForResponse((answer) => answer.url().startsWith(place.address))
  let answered = asked()
  await desk.clock.fastForward(60_000)
  await answered
  await turnsOver(desk)
  assert.equal(toPlace(), 1)
  await desk.clock.fastForward(11_000)
  answered = asked()
  await focus()
  await focus()
  await answered
  await turnsOver(desk)
  assert.equal(toPlace(), 2)
})

test('another device’s change to an open score waits while something is typed or the score plays, the score has no ✓ meanwhile, and it is taken once that ends', async () => {
  const { desk, phone } = await twoWith('Aria')
  const second = await desk.context().newPage()
  await second.goto(address)
  await kept(second, 'Aria')
  await openScore(desk, 'Aria')
  const waits = footSays(
    second,
    'Not synced yet. A change waits for the open score.',
  )

  const works: [begin: () => Promise<void>, end: () => Promise<void>][] = [
    [
      async () => {
        await desk.keyboard.press('e')
        await desk.keyboard.press(':')
        await desk.locator('input:focus').waitFor()
      },
      () => desk.keyboard.press('Escape'),
    ],
    [
      async () => {
        await desk.keyboard.press('Space')
        await desk.getByRole('button', { name: /^Pause/ }).waitFor()
      },
      async () => undefined,
    ],
  ]
  let was = 'C6'
  for (const [index, [begin, end]] of works.entries()) {
    const [letter, note] = index === 0 ? ['g', 'G5'] : ['a', 'A5']
    await changeFirstNote(phone, 'Aria', letter)
    await begin()
    await askNow(second)
    await waits.waitFor()
    assert.equal(
      await row(second, 'Aria').getByRole('img', { name: 'Synced' }).count(),
      0,
    )
    assert.equal(firstNoteOf(await storedScore(desk, 'Aria')), was)
    await end()
    // The desk's own tab asks again, with nothing done to have it to.
    await untilFirstNote(desk, 'Aria', note)
    await kept(second, 'Aria')
    await synced(second)
    was = note
  }
})

test('an open score that another device’s change waits for is duplicated as it is shown, and takes the change once it is left', async () => {
  const { desk, phone } = await twoWith('Aria')
  await desk.clock.install()
  await desk.reload()
  await openScore(desk, 'Aria')
  // The person is at work while a press lasts, and for a while after it,
  // which does not end while the page's clock stands still.
  await stopClockIn(desk, 1000)
  await desk.locator('.score-name h1').hover()
  await desk.mouse.down()
  await changeFirstNote(phone, 'Aria', 'g')
  await askNow(desk)
  await until(async () => {
    await desk.clock.runFor(100)
    return (await stored(desk, 'Aria')).waiting !== undefined
  })
  await desk.mouse.up()

  await desk.getByRole('button', { name: 'Options' }).click()
  await desk.getByRole('button', { name: 'Duplicate' }).click()
  await desk.locator('.score-name h1').getByText('Copy of Aria').waitFor()
  await desk.clock.resume()
  await toLibrary(desk)
  await untilFirstNote(desk, 'Aria', 'G5')
  await kept(desk, 'Copy of Aria')
  assert.equal(await firstNote(desk, 'Copy of Aria'), 'C6')
  assert.deepEqual(await copiesOf(desk, 'Aria'), ['Aria'])
  await askNow(phone)
  await kept(phone, 'Copy of Aria')
  assert.equal(await firstNote(phone, 'Copy of Aria'), 'C6')
})

test('a duplicate and a part made a new score are new at the place, and a duplicate undone is deleted there', async () => {
  const { desk, phone } = await twoWith('Aria')
  await changeFirstNote(desk, 'Aria', 'g')
  const { rev = 0 } = await stored(desk, 'Aria')
  assert.ok(rev > 1)

  await desk.getByRole('button', { name: 'More for Aria' }).click()
  await desk.getByRole('menuitem', { name: 'Duplicate' }).click()
  await kept(desk, 'Copy of Aria')
  assert.equal((await stored(desk, 'Copy of Aria')).rev, 1)
  assert.equal((await stored(desk, 'Aria')).rev, rev)
  await assertListed(desk)
  await askNow(phone)
  await kept(phone, 'Copy of Aria')
  assert.equal(await firstNote(phone, 'Copy of Aria'), 'G5')

  await row(desk, 'Aria').getByRole('button', { name: 'Undo' }).click()
  await atRev(desk, 'Copy of Aria', 2)
  await askNow(phone)
  await openTrash(phone)
  await inTrash(phone, 'Copy of Aria').waitFor()

  await desk.getByRole('button', { name: 'More for Aria' }).first().click()
  await desk.getByRole('menuitem', { name: 'Part as a new score' }).click()
  const form = desk.getByRole('dialog', { name: 'Part as a new score' })
  await form.getByLabel('Instrument').selectOption('Piano')
  await form.getByRole('button', { name: 'Make a score' }).click()
  await desk.locator('.score-name h1').getByText('Aria (piano)').waitFor()
  await atRev(desk, 'Aria (piano)', 1)
  assert.equal((await stored(desk, 'Aria')).rev, rev)
  await assertListed(desk)
  await askNow(phone)
  await phone.getByRole('link', { name: /^Aria \(piano\)/ }).waitFor()
})

test('another device’s change to an open score leaves the page where the reader has it', async () => {
  const desk = await device()
  await storeScores(desk, 1)
  const words = await startKeeping(desk)
  await notedCount(desk, 1, 1)
  const phone = await device()
  await getBack(phone, words)
  await notedCount(phone, 1, 1)
  await desk.setViewportSize({ width: 900, height: 400 })
  await desk.reload()
  await openScore(desk, 'Study 1')
  const top = () =>
    desk.locator('.sheet').evaluate((sheet) => Math.round(sheet.scrollTop))
  await desk.locator('.sheet').evaluate((sheet) => sheet.scrollTo(0, 400))
  await until(async () => (await top()) === 400)
  const drawn = () => desk.locator('.systems').innerHTML()
  const before = await drawn()

  await openScore(phone, 'Study 1')
  await writeFirstNote(phone, 'c')
  await notedCount(phone, 1, 2)
  await askNow(desk)
  await notedCount(desk, 1, 2)
  await until(async () => (await drawn()) !== before)
  assert.equal(await top(), 400)
})

test('a page that is hidden sends an edit at once, though it is never run again', async () => {
  const { desk } = await twoWith('Aria')
  await turnsOver(desk)
  await openScore(desk, 'Aria')
  await turnsOver(desk)
  // No timer of the page's fires from here on, as in a page that is frozen.
  await desk.clock.install()
  await desk.clock.pauseAt(Date.now() + 60_000)
  await turnsOver(desk)
  const sent = desk.waitForRequest(
    (request) =>
      request.method() === 'PUT' && request.url().startsWith(place.address),
  )
  for (const key of ['e', 'Home', 'n', 'g']) await desk.keyboard.press(key)
  await desk.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await sent
  await until(async () => (await stored(desk, 'Aria')).rev === 2)
  assert.equal(firstNoteOf(await storedScore(desk, 'Aria')), 'G5')
})

test('a score deleted while it is being sent is deleted at the place too, so another device never has it', async () => {
  const desk = await device()
  const words = await startKeeping(desk)
  const sends = await holdSends(desk.context())
  await makeScore(desk, 'Aria')
  await desk.keyboard.press('c')
  await toLibrary(desk)
  await sends.held
  await deleteScore(desk, 'Aria')
  sends.release()
  // The deletion has been sent once the place has the score's second
  // revision.
  await notedCount(desk, 1, 2)
  await assertListed(desk)

  const phone = await device()
  await getBack(phone, words)
  assert.equal(await row(phone, 'Aria').count(), 0)
})

// A server of this test's own, and a device whose person is its admin, marked
// with the command that whoever runs it has.
async function adminsDevice(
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

const people = (page: Page) => page.locator('#people')
const personRow = (page: Page, name: string) =>
  people(page)
    .locator('.people > li')
    .filter({ has: page.locator('summary', { hasText: name }) })

async function openPeople(page: Page): Promise<void> {
  await openPanel(page)
  await page.getByRole('button', { name: 'People' }).click()
  await people(page).getByText('Everyone together').waitFor()
}

test('a person sees how much room they use, and neither “People” nor anything fetched for it', async () => {
  const page = await device()
  await startKeeping(page)
  const made = requestsOf(page.context())
  await openPanel(page)
  await inPanel(page, 'You use 0 MB of 900 MB.').waitFor()
  assert.equal(await page.getByRole('button', { name: 'People' }).count(), 0)
  assert.deepEqual(
    made.filter(({ path }) => /people|PeoplePanel/i.test(path)),
    [],
  )
})

test('a person whose scores fill their own part of the room is told so, and an admin that “Room” doesn’t change it', async (t) => {
  const { page, server } = await adminsDevice(t, {
    PLACE_KEY_BYTES: '10000',
  })
  const phone = await device()
  const words = await startKeeping(phone, server)
  const theirs = placeOf(server.address, await personOf(words))
  await theirs.write('marks.b.1', new Uint8Array(9500), undefined, false)
  await openPanel(phone)
  await inPanel(phone, 'Scores use under 1 MB of under 1 MB.').waitFor()
  await openPeople(page)
  await people(page).locator('summary', { hasText: 'Joined on' }).last().click()
  await people(page).getByText('“Room” doesn’t change that.').first().waitFor()
})

test('an admin makes a code for someone, which is shown once, copied, and lets that person in under the name it was given', async (t) => {
  const { page, server } = await adminsDevice(t)
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  // The browser of the tests has no sheet to share with.
  await page.evaluate(() => {
    navigator.share = async (data) => {
      document.documentElement.dataset.shared = data?.text
    }
  })
  await openPeople(page)
  await page.getByText('Invite someone').click()
  await page.getByLabel('Their name').fill('Clara')
  await page.getByRole('button', { name: 'Make a code' }).click()
  const code = await people(page).locator('.invite-code').innerText()
  await page.getByRole('button', { name: 'Copy' }).click()
  await people(page).getByText('Copied.').waitFor()
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), code)
  await page.getByRole('button', { name: 'Share' }).click()
  assert.equal(
    await page.evaluate(() => document.documentElement.dataset.shared),
    `Invite code for Gakufu: ${code}\n${address}`,
  )

  await people(page).getByRole('button', { name: 'Close' }).click()
  await openPeople(page)
  await people(page).locator('.codes li').filter({ hasText: 'Clara' }).waitFor()
  assert.equal(await people(page).getByText(code).count(), 0)

  const phone = await device()
  await openPanel(phone)
  await nameServer(phone, server.address)
  await typeAsked(phone, await bringCode(phone, code))
  await inPanel(phone, 'Synced.').waitFor()
  await people(page).getByRole('button', { name: 'Close' }).click()
  await openPeople(page)
  await personRow(page, 'Clara').getByText('0 MB of 900 MB').waitFor()
  assert.equal(await people(page).locator('.codes li').count(), 0)
})

test('no field of “People” or “Beta features” on a phone has letters that Safari would zoom into', async (t) => {
  const phone = {
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  }
  const { page } = await adminsDevice(t, {}, phone)
  const sizes = () =>
    page
      .locator('.popover:popover-open')
      .locator('input, select')
      .evaluateAll((all) =>
        all.map((one) => Number.parseFloat(getComputedStyle(one).fontSize)),
      )
  await openPeople(page)
  await people(page).locator('.people summary').first().click()
  await people(page).getByText('Invite someone').click()
  const ofPeople = await sizes()
  assert.ok(ofPeople.length >= 3)
  assert.ok(Math.min(...ofPeople) >= 16, String(ofPeople))
  await people(page).getByRole('button', { name: 'Close' }).click()

  await openPanel(page)
  await page.getByRole('button', { name: 'Beta features' }).click()
  await page.getByRole('radio', { name: 'Only me' }).first().waitFor()
  const ofFeatures = await sizes()
  assert.ok(ofFeatures.length >= 3)
  assert.ok(Math.min(...ofFeatures) >= 16, String(ofFeatures))
})

test('a code that an admin cancels lets nobody in', async (t) => {
  const { page, server } = await adminsDevice(t)
  await openPeople(page)
  await page.getByText('Invite someone').click()
  await page.getByRole('button', { name: 'Make a code' }).click()
  const code = await people(page).locator('.invite-code').innerText()
  await people(page).getByRole('button', { name: 'Cancel' }).click()
  await people(page).getByText('Codes not used yet').waitFor({
    state: 'detached',
  })
  assert.equal(await people(page).getByText(code).count(), 0)

  const phone = await device()
  await openPanel(phone)
  await nameServer(phone, server.address)
  await phone.getByLabel('Invite code').fill(code)
  await phone.getByRole('button', { name: 'Next' }).click()
  await phone.getByRole('alert').waitFor()
})

test('an admin names a person, gives them other room, blocks them, and lets them in again, and has no way to block themselves', async (t) => {
  const { page, server } = await adminsDevice(t)
  const phone = await device()
  await startKeeping(phone, server)
  await openPeople(page)
  await personRow(page, 'You').locator('summary').click()
  assert.equal(
    await personRow(page, 'You').getByRole('button', { name: 'Block' }).count(),
    0,
  )

  // The server's own first admin has joined too, and was not here since.
  const theirs = personRow(page, 'Joined on').filter({ hasText: 'Last here' })
  await theirs.locator('summary').click()
  await theirs.getByLabel('Name').fill('Sam')
  await theirs.getByRole('button', { name: 'Rename' }).click()
  await personRow(page, 'Sam').waitFor()
  await personRow(page, 'Sam').getByLabel('Name').fill('')
  await personRow(page, 'Sam').getByRole('button', { name: 'Rename' }).click()
  await personRow(page, 'Sam').waitFor({ state: 'detached' })
  await theirs.getByLabel('Room').selectOption('250 MB')
  await theirs.getByRole('button', { name: 'Set' }).click()
  await theirs.getByText('0 MB of 250 MB').waitFor()
  await theirs.getByRole('button', { name: 'Block', exact: true }).click()
  await theirs.getByText('(blocked)').waitFor()
  await phone.reload()
  await footSays(phone, 'The server has blocked you.').waitFor()
  await theirs.getByRole('button', { name: 'Unblock' }).click()
  await theirs.getByText('(blocked)').waitFor({ state: 'detached' })
  await phone.reload()
  await synced(phone)
})

const features = (page: Page) => page.locator('#features')

// Has a feature on for whom the admin chooses.
async function tryOut(page: Page, name: string, whom: string): Promise<void> {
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

test('an admin has a feature off, on for themselves, or on for everyone, and each device follows with no request of its own, and with no network', async (t) => {
  const { page, server } = await adminsDevice(t)
  const { page: phone } = await openPhone(390, 844, 'on')
  await startKeeping(phone, server)
  // Help has an entry on the circle for whoever is offered it.
  const hasCircle = async (on: Page) => {
    await options(on).click()
    await on.getByRole('button', { name: 'Help' }).click()
    const help = on.getByRole('dialog', { name: 'Help' })
    await help.getByText('How things work').waitFor()
    const count = await help.getByText('The circle menu').count()
    await on.keyboard.press('Escape')
    return count > 0
  }
  assert.deepEqual(
    [await hasCircle(page), await hasCircle(phone)],
    [true, true],
  )

  await tryOut(page, 'Circle menu', 'Only me')
  const made = requestsOf(phone.context())
  await phone.reload()
  await synced(phone)
  assert.deepEqual(
    made.filter(({ path }) => /v1\/features|FeaturesPanel/.test(path)),
    [],
  )
  assert.deepEqual(
    [await hasCircle(page), await hasCircle(phone)],
    [true, false],
  )

  await tryOut(page, 'Circle menu', 'Off')
  assert.equal(await hasCircle(page), false)
  await page.context().route(`${server.address}/**`, (route) => route.abort())
  await page.reload()
  assert.equal(await hasCircle(page), false)

  // Without a server it is as the build has it.
  await openPanel(page)
  await stopSyncing(page)
  await page.keyboard.press('Escape')
  assert.equal(await hasCircle(page), true)
})

test('a feature turned off while a score is open is there until the score is closed, which keeps what was written with it', async (t) => {
  const { page, server } = await adminsDevice(t)
  const { page: phone } = await openPhone(390, 844, 'on')
  await startKeeping(phone, server)
  await openSampleOn(phone, 'Ode to Joy')
  const circle = phone.getByRole('button', { name: 'What to do' })
  await circle.waitFor()

  await tryOut(page, 'Circle menu', 'Off')
  const told = phone.waitForResponse((answer) =>
    answer.url().startsWith(`${server.address}/v1/library?`),
  )
  await phone.evaluate(() => window.dispatchEvent(new Event('online')))
  await told
  await phone.waitForFunction(() =>
    localStorage['gakufu.features'].includes('false'),
  )
  await circle.tap()
  await phone.getByRole('menuitem', { name: 'Write' }).tap()
  await circle.tap()
  await phone.getByRole('menuitem', { name: 'Sharp' }).tap()
  assert.equal(await circle.count(), 1)

  await toLibrary(phone)
  await openSampleOn(phone, 'Ode to Joy')
  await phone.getByRole('button', { name: 'Play' }).waitFor()
  assert.equal(await circle.count(), 0)
  const { parts } = await savedScore(phone, 'Ode to Joy')
  const [first] = parts[0]?.staves[0]?.measures[0]?.voices[0]?.events ?? []
  assert.equal(first?.notes[0]?.alter, 1)
})

test('measures ticked as compared on two devices while apart are ticked on both, once whoever runs the server offers it', async (t) => {
  const { page: desk, server, words } = await adminsDevice(t)
  await tryOut(desk, 'Compare with the page', 'Only me')
  await desk
    .locator('input[type=file]')
    .setInputFiles([minuetPages, minuetScore])
  await original(desk).waitFor()
  await toLibrary(desk)
  await kept(desk, 'Minuet in A minor')
  const phone = await device()
  await getBack(phone, words, server)
  const compared = (page: Page, count: number) =>
    row(page, 'Minuet in A minor').getByText(`${count} of 30 compared`)
  for (const page of [desk, phone]) {
    await compared(page, 0).waitFor()
    await openScore(page, 'Minuet in A minor')
    await original(page).waitFor()
    await page.context().setOffline(true)
    await page.keyboard.press('=')
  }
  await desk.keyboard.press('=')
  await phone.keyboard.press('ArrowRight')
  await phone.keyboard.press('=')
  for (const page of [desk, phone]) {
    await toLibrary(page)
    await compared(page, 1).waitFor()
  }
  await desk.context().setOffline(false)
  await kept(desk, 'Minuet in A minor')
  await phone.context().setOffline(false)
  await compared(phone, 2).waitFor()
  await kept(phone, 'Minuet in A minor')
  await askNow(desk)
  await compared(desk, 2).waitFor()
  assert.equal(await desk.getByText('(from another device)').count(), 0)
})

test('leaving a place ends the send another tab has under way, and lets no tab send again', async () => {
  // A place chosen in one tab is the other tab's too.
  const desk = await device()
  const second = await desk.context().newPage()
  await second.goto(address)
  await second.getByRole('heading', { name: 'Gakufu' }).waitFor()
  for (const page of [desk, second]) await page.clock.install()
  await startKeeping(desk)
  await synced(second)

  // The second tab is sending the first of two scores when the first
  // tab leaves.
  const sends = await holdSends(desk.context())
  const made = requestsOf(desk.context())
  for (const title of ['Aria', 'Bourrée']) {
    await makeScore(second, title)
    await second.keyboard.press('c')
    await toLibrary(second)
  }
  await syncDue(second)
  await sends.held
  await openPanel(desk)
  await stopSyncing(desk)
  const before = made.length
  sends.release()

  // Left in one tab, the place is left in the other, and a score made or
  // changed in either goes nowhere.
  await second.getByRole('button', { name: 'Options' }).click()
  await second.getByRole('button', { name: 'Turn on syncing' }).waitFor()
  await second.keyboard.press('Escape')
  await openScore(second, 'Aria')
  await writeFirstNote(second, 'g')
  await closePanel(desk)
  await makeScore(desk, 'Courante')
  await desk.keyboard.press('c')
  await toLibrary(desk)
  // The sync each change would have brought on is due, and each tab's has
  // had its turn.
  for (const page of [desk, second]) {
    await syncDue(page)
    await turnsOver(page)
  }

  const toPlace = made.filter(({ origin }) => origin === place.address)
  // One score was on its way, and the other was never sent.
  assert.deepEqual(
    toPlace.map(({ method }) => method).filter((method) => method !== 'GET'),
    ['PUT'],
  )
  assert.deepEqual(
    made.slice(before).filter(({ origin }) => origin === place.address),
    [],
  )
  for (const page of [desk, second]) {
    assert.equal(
      await page.evaluate(() => localStorage.getItem('gakufu.place')),
      null,
    )
  }
  assert.equal((await stored(desk, 'Aria')).rev, undefined)
})

// Holds a page's asking the test's place what changed until `release`, and
// resolves `held` once it has asked.
async function holdAsking(page: Page) {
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

test('a tab that changes a score while another tab syncs sends it afterwards, and the place is not taken for one that went back', async () => {
  const first = await device()
  await startKeeping(first)
  await makeScore(first, 'Aria')
  await first.keyboard.press('c')
  await toLibrary(first)
  await kept(first, 'Aria')
  const second = await first.context().newPage()
  await second.goto(address)
  await kept(second, 'Aria')

  const asking = await holdAsking(first)
  await first.evaluate(() => window.dispatchEvent(new Event('online')))
  await asking.held
  await second.clock.install()
  await openScore(second, 'Aria')
  await writeFirstNote(second, 'g')
  // The second tab's own sync is due, and waits for its turn.
  await syncDue(second)
  await until(async () => (await locks(second)).pending.includes(TURN))
  assert.equal((await stored(second, 'Aria')).rev, 1)
  asking.release()

  await kept(second, 'Aria')
  assert.equal((await stored(second, 'Aria')).rev, 2)
  await synced(first)
})

test('stopping asks first, says what brings syncing back, and does nothing until the answer', async () => {
  const desk = await device()
  const words = await startKeeping(desk)
  await openPanel(desk)
  await desk.getByRole('button', { name: 'Stop syncing' }).click()
  await inPanel(
    desk,
    'To come back you need your 24 words, or another synced device.',
  ).waitFor()
  await desk.getByRole('button', { name: 'Show the words' }).click()
  assert.equal(await wordsShown(desk), words)
  await desk.getByRole('button', { name: 'Back' }).click()
  await inPanel(desk, 'Synced.').waitFor()

  await stopSyncing(desk)
  await closePanel(desk)
  await getBack(desk, words)
})

test('syncing can be stopped while the server is first asked', async () => {
  const page = await device()
  const asking = await holdAsking(page)
  await openPanel(page)
  await nameServer(page)
  await typeAsked(page, await bringCode(page, await place.invite()))
  await asking.held
  await inPanel(page, 'Syncing.').waitFor()
  await inPanel(page, new URL(place.address).host).waitFor()
  await page.getByRole('button', { name: 'Stop syncing' }).waitFor()
  asking.release()
  await inPanel(page, 'Synced.').waitFor()
})

test('words nothing is synced with bring no scores back and start nothing, and the words shown once are gone when the panel is opened again', async () => {
  const page = await device()
  await openPanel(page)
  await nameServer(page)
  await page.getByRole('button', { name: 'Type the words' }).click()
  await page.getByLabel('The 24 words').fill(`${'abandon '.repeat(23)}art`)
  await page.getByRole('button', { name: 'Start syncing' }).click()
  await page
    .getByRole('alert')
    .getByText('Nothing is synced with those words.')
    .waitFor()
  assert.equal(
    await page.evaluate(() => localStorage.getItem('gakufu.place')),
    null,
  )

  await page.getByRole('button', { name: 'Back', exact: true }).click()
  assert.equal(await page.getByRole('alert').count(), 0)
  const code = await place.invite()
  await bringCode(page, code)
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  assert.equal(await page.getByLabel('Invite code').inputValue(), code)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.locator('.words-to-save li').nth(23).waitFor()
  await closePanel(page)
  await openPanel(page)
  await page.getByLabel('Invite code').waitFor()
  assert.equal(await page.locator('.words-to-save li').count(), 0)
})

test('a code that someone else used while the words were written down starts nothing, and says that it was used', async () => {
  const [first, friend] = [await device(), await device()]
  const code = await place.invite()
  const words: string[][] = []
  for (const page of [first, friend]) {
    await openPanel(page)
    await nameServer(page)
    words.push(await bringCode(page, code))
  }
  await typeAsked(first, words[0] ?? [])
  await inPanel(first, 'Synced.').waitFor()
  await typeAsked(friend, words[1] ?? [])
  await friend
    .getByRole('alert')
    .getByText('This code was used. Used it yourself? Type the words.')
    .waitFor()
  assert.equal(
    await friend.evaluate(() => localStorage.getItem('gakufu.place')),
    null,
  )
})

// Makes what a device keeps of the person as an earlier Gakufu wrote it,
// with the keys and no secret, and where a passkey could stand for the
// words, and opens the app again.
async function asKeptEarlier(page: Page, hasPasskey: boolean): Promise<void> {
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

test('a device that began with an earlier Gakufu goes on syncing: one with the words says nothing, and one with a passkey asks for the words until they are typed', async () => {
  const [desk, phone] = [await device(), await device()]
  const words = await startKeeping(desk)
  await asKeptEarlier(desk, false)
  await makeScore(desk, 'Aria')
  await toLibrary(desk)
  await kept(desk, 'Aria')
  assert.equal(await desk.getByText('Passkeys').count(), 0)

  await getBack(phone, words)
  await asKeptEarlier(phone, true)
  const told = phone.getByText(
    'Passkeys are gone. Options, “Syncing”: check your words.',
  )
  await told.waitFor()
  await openScore(phone, 'Aria')
  await writeFirstNote(phone, 'g')
  await kept(phone, 'Aria')
  await askNow(desk)
  await atRev(desk, 'Aria', 2)

  await openPanel(phone)
  await inPanel(phone, 'Synced.').waitFor()
  const field = phone.getByLabel('Your 24 words')
  await field.fill(`${'abandon '.repeat(23)}art`)
  await phone.getByRole('button', { name: 'Check them' }).click()
  await phone
    .getByRole('alert')
    .getByText('Those words are for other scores.')
    .waitFor()
  await field.fill(words)
  await phone.getByRole('button', { name: 'Check them' }).click()
  await field.waitFor({ state: 'detached' })
  await inPanel(phone, 'Synced.').waitFor()
  await closePanel(phone)
  await phone.reload()
  await kept(phone, 'Aria')
  await synced(phone)
  assert.equal(await told.count(), 0)
})

test('a device that began with an earlier Gakufu is asked for its words once, when it first shows them or adds a device', async () => {
  const desk = await device()
  const words = await startKeeping(desk)
  await asKeptEarlier(desk, false)
  await openPanel(desk)
  await inPanel(desk, 'Synced.').waitFor()
  assert.equal(await desk.getByLabel('Your 24 words').count(), 0)
  await desk.getByRole('button', { name: 'Show the words' }).click()
  await desk.getByLabel('Your 24 words').fill(words)
  await desk.getByRole('button', { name: 'Check them' }).click()
  assert.equal(await wordsShown(desk), words)

  await closePanel(desk)
  await desk.reload()
  await openPanel(desk)
  await desk.getByRole('button', { name: 'Add a device' }).click()
  await desk.locator('.shown-letters').waitFor()
})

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
function standInCamera(): void {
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
const cameraOf = (page: Page) =>
  page.evaluate(() => ({
    asked: window.camera.asked,
    isOn: window.camera.tracks.some(({ readyState }) => readyState === 'live'),
  }))

// Shows a code for a new device, and resolves with its letters.
async function showCode(page: Page): Promise<string> {
  await openPanel(page)
  await page.getByRole('button', { name: 'Add a device' }).click()
  return page.locator('.shown-letters').innerText()
}

// Opens what a new device scans a code with, or types one.
async function openScanner(page: Page): Promise<void> {
  await openPanel(page)
  await page.getByRole('button', { name: 'Scan a code' }).click()
}

async function wordsShown(page: Page): Promise<string> {
  await page.locator('.words-to-save li').nth(23).waitFor()
  return (await page.locator('.words-to-save li').allInnerTexts()).join(' ')
}

// Everything a device's pages say to anyone from now on: each request, with
// its address, its headers, and its body, and each line of the log.
function saidBy(page: Page): string[] {
  const said: string[] = []
  page.context().on('request', (request) => {
    const body = request.postDataBuffer()?.toString('latin1') ?? ''
    said.push(`${request.url()} ${JSON.stringify(request.headers())} ${body}`)
  })
  page.on('console', (message) => said.push(message.text()))
  return said
}

test('a new device is added by scanning the code a synced one shows, and then has the scores and the words: the camera is on only while it looks, and nothing sent or logged holds the secret or the code', async () => {
  const [desk, phone] = [await device(), await device()]
  const words = await startKeeping(desk)
  await makeScore(desk, 'Aria')
  await toLibrary(desk)
  await kept(desk, 'Aria')
  await phone.addInitScript(standInCamera)
  await phone.reload()
  const said = [saidBy(desk), saidBy(phone)]

  const letters = await showCode(desk)
  assert.match(letters, /^\w{4}-\w{4}-\w{4}$/)
  const picture = await desk.getByAltText('The code to scan').screenshot()
  await openPanel(phone)
  assert.deepEqual(await cameraOf(phone), { asked: 0, isOn: false })
  await phone.getByRole('button', { name: 'Scan a code' }).click()
  await until(async () => (await cameraOf(phone)).isOn)
  await phone.evaluate(
    (shown) => window.camera.sees(shown),
    `data:image/png;base64,${picture.toString('base64')}`,
  )
  await goOnWithCode(phone)
  await inPanel(phone, 'Synced.').waitFor()
  assert.deepEqual(await cameraOf(phone), { asked: 1, isOn: false })
  await inPanel(desk, 'By your new device? Then you’re done.').waitFor()
  // Nobody can tell from here whose device it was.
  await inPanel(
    desk,
    'Someone else? They can see, change, and delete all your scores.',
  ).waitFor()
  await inPanel(
    desk,
    'Press “Stop syncing” on all your devices, now.',
  ).waitFor()

  await phone.getByRole('button', { name: 'Show the words' }).click()
  assert.equal(await wordsShown(phone), words)
  await closePanel(phone)
  await kept(phone, 'Aria')

  const secret = Buffer.from(await secretOf(words))
  for (const hidden of [
    secret.toString('latin1'),
    secret.toString('hex'),
    secret.toString('base64url'),
    secret.toString('base64').replace(/=+$/, ''),
    words,
    letters,
    letters.replaceAll('-', ''),
  ]) {
    assert.equal(said.flat().filter((one) => one.includes(hidden)).length, 0)
  }
  assert.ok(said.every((one) => one.length > 0))
})

test('the camera is let go when the panel is closed while it looks', async () => {
  const page = await device()
  await page.addInitScript(standInCamera)
  await page.reload()
  await openScanner(page)
  await until(async () => (await cameraOf(page)).isOn)
  await closePanel(page)
  await until(async () => !(await cameraOf(page)).isOn)
})

test('where the camera is refused the code is typed instead, one for a server that isn’t the usual one asks first on a device with nothing of its own too, and one that was used adds no other device', async () => {
  const [desk, phone, other] = [await device(), await device(), await device()]
  await startKeeping(desk)
  const letters = await showCode(desk)
  for (const page of [phone, other]) {
    await page.evaluate(() =>
      Object.defineProperty(MediaDevices.prototype, 'getUserMedia', {
        value: () =>
          Promise.reject(new DOMException('Refused', 'NotAllowedError')),
      }),
    )
    await openScanner(page)
    await page
      .getByRole('alert')
      .getByText('The camera can’t be used. Type the code.')
      .waitFor()
    await nameServer(page)
    await page
      .getByLabel('Or type the code')
      .fill(letters.toLowerCase().replaceAll('-', ' '))
    const made = requestsOf(page.context())
    await page.getByRole('button', { name: 'Start syncing' }).click()
    await inPanel(page, 'Go on only if the other is yours.').waitFor()
    assert.deepEqual(
      made
        .filter(({ origin }) => origin === place.address)
        .map(({ path }) => path),
      ['/v1/place'],
    )
    await goOnWithCode(page)
    if (page === phone) await inPanel(page, 'Synced.').waitFor()
  }
  await other
    .getByRole('alert')
    .getByText('That code is no good now. See what your synced device says.')
    .waitFor()
  assert.equal(
    await other.evaluate(() => localStorage.getItem('gakufu.place')),
    null,
  )
})

// Goes on with a code that was read, at a server that is not the usual one.
async function goOnWithCode(page: Page): Promise<void> {
  await inPanel(page, 'Go on only if the other is yours.').waitFor()
  await inPanel(page, new URL(place.address).host).waitFor()
  await page.getByRole('button', { name: 'Start syncing' }).click()
}

// Types the letters of a code on a device whose camera there is none of.
async function typeCode(page: Page, letters: string): Promise<void> {
  await openScanner(page)
  await nameServer(page)
  await page.getByLabel('Or type the code').fill(letters)
  await page.getByRole('button', { name: 'Start syncing' }).click()
}

test('a device with scores of its own says where they will be before a code is used, and nothing is taken or sent until then', async () => {
  const [desk, phone] = [await device(), await device()]
  const words = await startKeeping(desk)
  await makeScore(phone, 'Mine')
  await toLibrary(phone)
  const letters = await showCode(desk)
  const made = requestsOf(phone.context())
  await typeCode(phone, letters)
  await inPanel(phone, 'Go on only if the other is yours.').waitFor()
  await inPanel(phone, new URL(place.address).host).waitFor()
  const asked = () => made.filter(({ origin }) => origin === place.address)
  assert.deepEqual(
    asked().map(({ path }) => path),
    ['/v1/place'],
  )
  await phone.getByRole('button', { name: 'Back' }).click()
  await phone.getByLabel('Or type the code').waitFor()
  assert.equal(asked().length, 1)

  await closePanel(phone)
  await typeCode(phone, letters)
  await goOnWithCode(phone)
  await inPanel(phone, 'Synced.').waitFor()
  await until(async () => {
    const { changes } = await placeOf(
      place.address,
      await personOf(words),
    ).changes(0)
    return changes.length === 1
  })
})

test('a code is good for nothing once it is no longer shown, and says which server it is for where it is typed', async () => {
  const desk = await device()
  await startKeeping(desk)
  for (const leave of ['Back', 'Close']) {
    const letters = await showCode(desk)
    await inPanel(desk, 'First put this under “Another server”:').waitFor()
    await inPanel(desk, place.address).waitFor()
    const takenBack = desk.waitForResponse(
      (answer) => answer.request().method() === 'DELETE' && answer.ok(),
    )
    await desk
      .locator('#place')
      .getByRole('button', { name: leave, exact: true })
      .click()
    await takenBack
    if (leave === 'Back') await closePanel(desk)
    const other = await device()
    await typeCode(other, letters)
    await goOnWithCode(other)
    await other
      .getByRole('alert')
      .getByText('That code is no good now.')
      .waitFor()
  }
})

test('a code that nobody used in five minutes is no longer shown, and another is made', async () => {
  const desk = await device()
  await startKeeping(desk)
  await desk.clock.install()
  const first = await showCode(desk)
  await desk.clock.runFor(290_000)
  assert.equal(await desk.locator('.shown-letters').innerText(), first)
  await desk.clock.runFor(15_000)
  await inPanel(desk, 'That code is too old.').waitFor()
  assert.equal(await desk.locator('.shown-code').count(), 0)
  // The server's clock has not moved, and what is signed is held to it.
  await desk.clock.setSystemTime(new Date())
  await desk.getByRole('button', { name: 'New code' }).click()
  assert.notEqual(await desk.locator('.shown-letters').innerText(), first)
})

test('the words bring a person back on another device before any score has been sent', async () => {
  const desk = await device()
  const sent = requestsOf(desk.context())
  const words = await startKeeping(desk)
  const phone = await device()
  await getBack(phone, words)
  // Beside what the open panel asks: what the place is, and the room there is.
  // And once, whether it lost any file.
  const asides = ['/v1/place', '/v1/room', '/v1/files']
  assert.deepEqual(
    sent
      .filter(
        ({ origin, path }) =>
          origin === place.address && !asides.includes(path),
      )
      .map(({ method, path }) => `${method} ${path}`),
    ['POST /v1/invite', 'PUT /v1/library', 'GET /v1/library'],
  )
})

test('a browser that lacks what a place needs says so, and chooses none', async () => {
  const context = await newContext()
  const page = await context.newPage()
  await page.addInitScript(() => {
    const importKey = crypto.subtle.importKey.bind(crypto.subtle)
    Object.defineProperty(crypto.subtle, 'importKey', {
      value: (...asked: Parameters<typeof importKey>) =>
        asked[2] === 'Ed25519'
          ? Promise.reject(
              new DOMException('Unrecognized name', 'NotSupportedError'),
            )
          : importKey(...asked),
    })
  })
  await page.goto(address)
  await openPanel(page)
  await inPanel(page, 'This browser is too old. Update it.').waitFor()
  assert.equal(await page.getByLabel('Invite code').count(), 0)
})

test('what fails unforeseen is said, in the panel and by syncing, and a score that was not synced has no ✓', async () => {
  const desk = await device()
  // The browser refuses to store who the person is.
  await desk.evaluate(() => {
    const { put } = IDBObjectStore.prototype
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === 'identity') {
        throw new DOMException('No room', 'QuotaExceededError')
      }
      return put.call(this, value, key)
    }
  })
  await openPanel(desk)
  await nameServer(desk)
  await typeAsked(desk, await bringCode(desk, await place.invite()))
  await desk
    .getByRole('alert')
    .getByText('This device is full. Empty the trash or remove a book from it.')
    .waitFor()

  await desk.reload()
  await startKeeping(desk)
  await makeScore(desk, 'Bourrée')
  await toLibrary(desk)
  await kept(desk, 'Bourrée')
  const { id } = await storedScore(desk, 'Bourrée')
  await desk.evaluate((other) => {
    const { put } = IDBObjectStore.prototype
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === 'noted' && value.id !== other) {
        throw new DOMException('Not stored', 'UnknownError')
      }
      return put.call(this, value, key)
    }
  }, id)
  await openScore(desk, 'Bourrée')
  await writeFirstNote(desk, 'g')
  await makeScore(desk, 'Aria')
  await toLibrary(desk)
  await desk.getByText('Not synced: “Aria”. Reload the page.').waitFor()
  // One that the browser fails at holds up no other.
  await kept(desk, 'Bourrée')
  const mark = row(desk, 'Aria').getByRole('img', { name: 'Synced' })
  assert.equal(await mark.count(), 0)
})

test('a score there is no room for on a device is named there while the others come, and comes once the trash is emptied', async () => {
  const desk = await device()
  const words = await startKeeping(desk)
  await makeScore(desk, 'Bourrée')
  await toLibrary(desk)
  await kept(desk, 'Bourrée')
  const phone = await device()
  await getBack(phone, words)
  await kept(phone, 'Bourrée')
  await phone.evaluate(() => {
    const { put } = IDBObjectStore.prototype
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === 'scores' && value.title === 'Aria') {
        throw new DOMException('No room', 'QuotaExceededError')
      }
      return put.call(this, value, key)
    }
    window.addEventListener('room is made', () => {
      IDBObjectStore.prototype.put = put
    })
  })
  for (const title of ['Aria', 'Courante']) {
    await makeScore(desk, title)
    await toLibrary(desk)
    await kept(desk, title)
  }

  await askNow(phone)
  await kept(phone, 'Courante')
  const isFull = footSays(
    phone,
    'No room for “Aria”. This device is full. Empty the trash or remove a book from it.',
  )
  await isFull.waitFor()

  await deleteScore(phone, 'Bourrée')
  await until(async () => {
    const { changes } = await placeOf(
      place.address,
      await personOf(words),
    ).changes(0)
    return changes.some(({ deleted }) => deleted)
  })
  await turnsOver(phone)
  // It is tried again once the deletion is sent, and there is still no room.
  await askNow(phone)
  await turnsOver(phone)
  await isFull.waitFor()
  await phone.evaluate(() => window.dispatchEvent(new Event('room is made')))
  await emptyTrash(phone)
  await kept(phone, 'Aria')
  await isFull.waitFor({ state: 'detached' })
})

test('a server that did all it can in a day is said to go on when the next one begins, by what it says itself and where its host answers for it', async () => {
  const desk = await device()
  await startKeeping(desk)
  await desk.clock.setFixedTime(new Date())
  const ends = await desk.evaluate(() => {
    const midnight = new Date(new Date().toISOString().slice(0, 10))
    midnight.setUTCDate(midnight.getUTCDate() + 1)
    return midnight.toLocaleTimeString([], { timeStyle: 'short' })
  })
  const isOfServer = ({ origin }: URL) => origin === place.address
  const sent: string[] = []
  await desk.route(isOfServer, (route) => {
    if (route.request().method() !== 'PUT') return route.continue()
    sent.push(route.request().url())
    return route.fulfill({
      status: 503,
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: { error: 'No more today', protocol: 1, reason: 'dayOver' },
    })
  })
  for (const title of ['Aria', 'Bourrée']) {
    await makeScore(desk, title)
    await toLibrary(desk)
  }
  await footSays(
    desk,
    `The rest is synced at ${ends}. The server did all it can today.`,
  ).waitFor()
  await askNow(desk)
  await turnsOver(desk)
  assert.equal(sent.length, 1)

  // Over its day of requests Cloudflare answers with a page of its own, which
  // no other page may read.
  await desk.unroute(isOfServer)
  await desk.route(isOfServer, (route) =>
    route.fulfill({
      status: 429,
      headers: { 'Access-Control-Allow-Origin': 'https://another.example' },
      body: 'Error 1027',
    }),
  )
  await askNow(desk)
  await footSays(
    desk,
    `The server takes nothing now. It may go on at ${ends}.`,
  ).waitFor()
})

test('writing in an open score is sent once a minute at most, however often it is paused, and the rest once the score is left', async () => {
  const desk = await device()
  await startKeeping(desk)
  await makeScore(desk, 'Aria')
  await toLibrary(desk)
  await kept(desk, 'Aria')
  await desk.clock.install()
  await openScore(desk, 'Aria')
  await turnsOver(desk)
  const made = requestsOf(desk.context())
  const sent = () => made.filter(({ method }) => method === 'PUT').length
  await desk.keyboard.press('e')
  for (let pause = 0; pause < 12; pause += 1) {
    const letter = pause % 2 ? 'c' : 'd'
    for (const key of ['Escape', 'Home', 'n', letter]) {
      await desk.keyboard.press(key)
    }
    await desk.clock.runFor(10_000)
    await turnsOver(desk)
  }
  assert.ok(sent() >= 1 && sent() <= 2, `${sent()} were sent in two minutes`)

  await desk.keyboard.press('g')
  await toLibrary(desk)
  await desk.clock.runFor(4000)
  await kept(desk, 'Aria')
})

test('a place that fails is said to be down and is tried again, and is not said to have refused', async () => {
  const desk = await device()
  await startKeeping(desk)
  await desk.clock.install()
  const isOfLibrary = ({ origin, pathname }: URL) =>
    origin === place.address && pathname.startsWith('/v1/library')
  await desk.route(isOfLibrary, (route) =>
    route.fulfill({
      status: 500,
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: { error: 'The place failed', protocol: 1 },
    }),
  )
  await makeScore(desk, 'Aria')
  await desk.keyboard.press('c')
  await toLibrary(desk)
  await desk.clock.fastForward(4000)
  await desk
    .getByText('Not synced yet. The server is down. Trying again.')
    .waitFor()
  await turnsOver(desk)

  await desk.unroute(isOfLibrary)
  await desk.clock.fastForward(30_000)
  await kept(desk, 'Aria')
  await synced(desk)
})

test(
  'pulling the library down syncs at once, and says why it could not',
  chromiumOnly('only Chromium is told of a finger that is held'),
  async () => {
    const { page: phone } = await openPhone()
    const words = await startKeeping(phone)
    const desk = await device()
    await getBack(desk, words)
    await makeScore(desk, 'Aria')
    await toLibrary(desk)
    await kept(desk, 'Aria')
    assert.equal(await row(phone, 'Aria').count(), 0)

    const pull = async () => {
      await phone.locator('.pull:not([data-at])').waitFor({ state: 'attached' })
      const finger = await fingerOn(phone)
      await finger.down({ x: 195, y: 200 })
      await finger.by(0, 160)
      await finger.up()
    }
    const sign = phone.locator('.library > .pull')
    await pull()
    await sign.getByText('Up to date.').waitFor()
    await row(phone, 'Aria').waitFor()

    const isOfLibrary = ({ origin, pathname }: URL) =>
      origin === place.address && pathname.startsWith('/v1/library')
    await phone.route(isOfLibrary, (route) => route.abort())
    await pull()
    await sign.getByText('No answer. Check the network.').waitFor()
    await phone.unroute(isOfLibrary)
    await pull()
    await sign.getByText('Up to date.').waitFor()
  },
)

test('leaving does not wait for a tab that never ends its sync, and a place can be chosen again', async () => {
  const desk = await device()
  await startKeeping(desk)
  await makeScore(desk, 'Aria')
  await desk.keyboard.press('c')
  await toLibrary(desk)
  await kept(desk, 'Aria')
  // A second tab holds the turn to sync as one the browser suspended does.
  const second = await desk.context().newPage()
  await second.goto(address)
  await synced(second)
  await second.evaluate(() => {
    // Its turn is taken from it, which the browser tells it by a
    // rejection.
    navigator.locks
      .request('gakufu-place', () => new Promise(() => {}))
      .catch(() => undefined)
  })

  await openPanel(desk)
  await stopSyncing(desk)
  await desk.waitForFunction(
    () => localStorage.getItem('gakufu.place') === null,
  )
  await notedCount(desk, 0)
  await closePanel(desk)
  await startKeeping(desk)
  await kept(desk, 'Aria')
})

test('a sync that has kept its turn too long ends there, and goes on in a turn of its own', async () => {
  const desk = await device()
  await startKeeping(desk)
  const sends = await holdSends(desk.context())
  const made = requestsOf(desk.context())
  for (const title of ['Aria', 'Bourrée']) {
    await makeScore(desk, title)
    await desk.keyboard.press('c')
    await toLibrary(desk)
  }
  // The first of two scores is on its way for three minutes.
  await sends.held
  await desk.clock.install()
  await desk.clock.fastForward(3 * 60_000)
  sends.release()
  await kept(desk, 'Aria')
  await kept(desk, 'Bourrée')

  // What the place was asked: what changed, and each score sent.
  const asked = made
    .filter(({ origin }) => origin === place.address)
    .filter(({ method, path }) => method === 'PUT' || path === '/v1/library')
    .map(({ method, path }) => (method === 'PUT' ? 'a score' : path))
  // Opening each score asked once before that.
  const first = asked.indexOf('a score')
  assert.deepEqual(asked.slice(first - 1, first + 3), [
    '/v1/library',
    'a score',
    '/v1/library',
    'a score',
  ])
})

test('a score left for another page and come back to is held open again, and a page shown again as the browser kept it is loaded anew', async () => {
  const page = await device()
  const holdsOpen = async () =>
    (await locks(page)).held.some((name) => name.startsWith(OPEN))
  const isAsKept = () =>
    page.evaluate(() => document.documentElement.dataset.kept === 'yes')
  const showAsKept = () =>
    page.evaluate(() => {
      document.documentElement.dataset.kept = 'yes'
      window.dispatchEvent(
        new PageTransitionEvent('pageshow', { persisted: true }),
      )
    })

  // At the library nothing is held, and the page stays as it is.
  await showAsKept()
  assert.equal(await isAsKept(), true)

  await makeScore(page, 'Aria')
  assert.equal(await holdsOpen(), true)
  await page.goto(`${address}licences.txt`)
  await page.goBack()
  await page.locator('.systems svg').first().waitFor()
  assert.equal(await holdsOpen(), true)

  const loaded = page.waitForEvent('load')
  await showAsKept()
  await loaded
  await page.locator('.systems svg').first().waitFor()
  assert.equal(await isAsKept(), false)
  assert.equal(await holdsOpen(), true)
})

// Stores as many scores as `count` in a device's library, each the same
// music under a title and an id of its own.
async function storeScores(page: Page, count: number): Promise<void> {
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

test('a library that takes more than one turn to send is sent turn by turn to a store made again: each score once, and nothing says kept until every score is', async (t) => {
  const desk = await device()
  await storeScores(desk, 150)
  const words = await startKeeping(desk)
  await notedCount(desk, 150, 1)

  // The place's address now answers from a store made again, and each
  // request costs the device's clock a second, so that a turn of two
  // minutes ends before 150 scores are sent.
  const folder = await mkdtemp(join(tmpdir(), 'gakufu-place-'))
  t.after(() => rm(folder, { recursive: true }))
  const file = join(folder, 'place.sqlite')
  // It lets the person in at its own address first.
  const made = await startOnNode({}, file)
  await someoneAt(made, await personOf(words))
  await made.stop()
  const madeAgain = await startOnNode({ PLACE_ADDRESS: place.address }, file)
  t.after(() => madeAgain.stop())
  await options(desk).click()
  await desk.clock.install()
  const asked: string[] = []
  const sent: string[] = []
  let saidSyncedWhileSending = 0
  const isOfLibrary = ({ origin, pathname }: URL) =>
    origin === place.address && pathname.startsWith('/v1/library')
  await desk.route(isOfLibrary, async (route) => {
    const request = route.request()
    const { pathname } = new URL(request.url())
    const [, id] = /^\/v1\/library\/(.+)$/.exec(pathname) ?? []
    const kind = id === undefined ? 'list' : 'scores'
    if (asked.at(-1) !== kind) asked.push(kind)
    if (request.method() === 'PUT' && id !== undefined) {
      sent.push(id)
      saidSyncedWhileSending += await syncLine(desk, /Synced\./).count()
    }
    await desk.clock.fastForward(1000)
    await route.continue({
      url: request.url().replace(place.address, madeAgain.address),
    })
  })
  await desk.evaluate(() => window.dispatchEvent(new Event('online')))
  await syncLine(desk, /Syncing\./).waitFor()
  await syncLine(desk, /Synced\./).waitFor({ timeout: 120_000 })

  // Two turns, each of which asked what changed and then sent scores.
  assert.deepEqual(asked, ['list', 'scores', 'list', 'scores'])
  assert.equal(sent.length, 150)
  assert.equal(new Set(sent).size, 150)
  assert.equal(saidSyncedWhileSending, 0)
  await notedCount(desk, 150, 1)
})

test('a place that refuses more scores than one turn can send is asked once for each, and is then said to be full', async () => {
  const desk = await device()
  await startKeeping(desk)
  await desk.clock.install()
  const sent: string[] = []
  await desk.route(`${place.address}/v1/library/*`, async (route) => {
    sent.push(route.request().url())
    // Each answer costs the device's clock a second.
    await desk.clock.fastForward(1000)
    await route.fulfill({
      status: 507,
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: { error: 'No room', protocol: 1 },
    })
  })
  await storeScores(desk, 150)
  await desk.evaluate(() => window.dispatchEvent(new Event('online')))
  await footSays(
    desk,
    'Not synced. Your room is full: delete some scores.',
  ).waitFor({ timeout: 120_000 })
  await turnsOver(desk)
  assert.equal(sent.length, 150)
  assert.equal(new Set(sent).size, 150)
})

test('a score opened straight from another is still held once the first is let go, so the page shown again as the browser kept it is loaded anew', async () => {
  const page = await device()
  await makeScore(page, 'Aria')
  const aria = await page.evaluate(() => location.hash)
  await toLibrary(page)
  await makeScore(page, 'Bourrée')
  // The first score's last save is still being stored when the next is
  // held.
  await page.keyboard.press('c')
  await page.evaluate((hash) => {
    location.hash = hash
  }, aria)
  await page.getByRole('heading', { name: 'Aria', level: 1 }).waitFor()
  await until(async () => {
    const { held } = await locks(page)
    return held.filter((name) => name.startsWith(OPEN)).length === 1
  })

  const loaded = page.waitForEvent('load')
  await page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent('pageshow', { persisted: true }),
    ),
  )
  await loaded
  await page.getByRole('heading', { name: 'Aria', level: 1 }).waitFor()
})

// Suspends a tab, as the browser does, at the moment its sync has a
// score's lock to replace the score, the first time it does. The page's
// root says when it is there. It hears nothing more until the window is
// told to wake, and then of the lock it was given before it hears what
// became of that lock.
async function suspendWhileReplacing(page: Page): Promise<void> {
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

test('a score that a suspended tab’s sync has kept to replace opens all the same, and that sync replaces nothing when it wakes: the next edit and another device’s become two scores', async () => {
  const desk = await device()
  const words = await startKeeping(desk)
  await makeScore(desk, 'Aria')
  await desk.keyboard.press('c')
  await toLibrary(desk)
  await kept(desk, 'Aria')
  const phone = await device()
  await getBack(phone, words)
  await kept(phone, 'Aria')
  const second = await desk.context().newPage()
  await second.goto(address)
  await kept(second, 'Aria')

  // The phone changes the score, and the desk's first tab is suspended as
  // it takes the change.
  await openScore(phone, 'Aria')
  await writeFirstNote(phone, 'g')
  await kept(phone, 'Aria')
  await desk.clock.install()
  await suspendWhileReplacing(desk)
  await desk.evaluate(() => window.dispatchEvent(new Event('online')))
  await desk.waitForFunction(
    () => document.documentElement.dataset.suspended === 'yes',
  )

  // The second tab waits for the score, and then takes it.
  await second.clock.install()
  await second.getByRole('link', { name: /^Aria/ }).click()
  await until(async () =>
    (await locks(second)).pending.some((name) => name.startsWith(OPEN)),
  )
  await second.clock.fastForward(5000)
  await second.locator('.systems svg').first().waitFor()
  // With a line being typed there it takes no change by itself.
  await second.keyboard.press('e')
  await second.keyboard.press(':')

  // The first tab wakes later than a sync keeps a score, and its turn ends
  // with the score as the second tab read it.
  await desk.clock.fastForward(3000)
  await desk.evaluate(() => window.dispatchEvent(new Event('wake')))
  await turnsOver(desk)
  assert.equal(await firstNote(second, 'Aria'), 'C6')

  await second.keyboard.press('Escape')
  await writeFirstNote(second, 'a')
  await kept(second, 'Aria')
  await kept(second, 'Aria \\(from another device\\)')
  assert.equal(await firstNote(second, 'Aria'), 'A5')
  assert.equal(await firstNote(second, 'Aria (from another device)'), 'G5')
})
