// Keeping scores at a place, with two browser contexts as two devices and
// a place started for the test.

import assert from 'node:assert/strict'
import { stat } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { odeToJoy, type Score } from '@gakufu/core'
import { identityOf, placeOf, secretOf } from '@gakufu/place'
import { chromiumOnly } from '@gakufu/test-browser'
import type { BrowserContext, Page } from 'playwright'
import { seal } from '../../../../packages/place/src/sealing.ts'
import {
  startOnNode,
  type TestPlace,
} from '../../../../services/place/test/testPlace.ts'
import { address, newContext } from './app.ts'
import { openSounds, stopClockIn } from './editorPage.ts'
import { keptOf, savedScore, storedScore } from './savedScore.ts'

let place: TestPlace

before(async () => {
  place = await startOnNode({
    PLACE_NAME: 'The test’s place',
    // Each test is a person of its own.
    PLACE_MOST_KEYS: '100',
  })
})

after(() => place?.stop())

// A device: a browser with storage of its own, at the library.
async function device(): Promise<Page> {
  const page = await (await newContext()).newPage()
  await page.goto(address)
  await page.getByRole('heading', { name: 'Gakufu' }).waitFor()
  return page
}

async function openPanel(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Options' }).click()
  await page.getByRole('button', { name: 'Place', exact: true }).click()
}

// Opens the place's panel from Options and looks a place up: the test's
// own, unless another's address is given.
async function findPlace(page: Page, address = place.address): Promise<void> {
  await openPanel(page)
  await page.getByLabel('Address').fill(address)
  await page.getByRole('button', { name: 'Find it' }).click()
  await page.getByRole('button', { name: 'Keep my scores here' }).waitFor()
}

async function closePanel(page: Page): Promise<void> {
  await page.locator('#place').getByRole('button', { name: 'Close' }).click()
}

const inPanel = (page: Page, words: string) =>
  page.locator('#place').getByText(words)

// Takes a place as a new person, proving the 24 words by typing them
// back, and resolves with them.
async function startKeeping(page: Page, address?: string): Promise<string> {
  await findPlace(page, address)
  await page.getByRole('button', { name: 'Keep my scores here' }).click()
  const words = await page.locator('.words-to-save li').allInnerTexts()
  await page.getByLabel('The words, typed back').fill(words.join(' '))
  await page.getByRole('button', { name: 'Start keeping' }).click()
  await inPanel(page, 'Kept at the place.').waitFor()
  await closePanel(page)
  return words.join(' ')
}

async function getBack(page: Page, words: string): Promise<void> {
  await findPlace(page)
  await page.getByRole('button', { name: 'Get my scores back' }).click()
  await page.getByLabel('The 24 words').fill(words)
  await page.getByRole('button', { name: 'Get my scores back' }).click()
  await inPanel(page, 'Kept at the place.').waitFor()
  await closePanel(page)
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

const row = (page: Page, title: string) =>
  page.getByRole('listitem').filter({
    has: page.getByRole('link', { name: new RegExp(`^${title} ?Recorder`) }),
  })

// Waits until the place has the score as the device has it.
async function kept(page: Page, title: string): Promise<void> {
  await row(page, title)
    .getByRole('img', { name: 'Kept at the place' })
    .waitFor()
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
// `waitForFunction` takes a promise for a yes.
async function until(isSo: () => Promise<boolean>): Promise<void> {
  while (!(await isSo())) continue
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
  await until(async () => {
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
  for (const key of ['e', 'n', letter]) await page.keyboard.press(key)
  await toLibrary(page)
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
  await page.getByText('This browser', { exact: true }).waitFor()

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

test('no place is used until the words shown have been typed back', async () => {
  const page = await device()
  const made = requestsOf(page.context())
  await findPlace(page)
  await page.getByText('The test’s place').waitFor()
  await page.getByRole('button', { name: 'Keep my scores here' }).click()
  await page.locator('.words-to-save li').first().waitFor()
  const another = `${'abandon '.repeat(23)}art`
  await page.getByLabel('The words, typed back').fill(another)
  await page.getByRole('button', { name: 'Start keeping' }).click()
  await page.getByRole('alert').getByText('Not the words shown.').waitFor()

  assert.equal(
    await page.evaluate(() => localStorage.getItem('gakufu.place')),
    null,
  )
  assert.deepEqual(
    made
      .filter(({ origin }) => origin === place.address)
      .map(({ path }) => path),
    ['/v1/place'],
  )
})

test('a score made on one device is on the other, one edited on both while apart becomes two, and the words bring everything back to a cleared browser', async () => {
  const desk = await device()
  const sent = requestsOf(desk.context())
  const words = await startKeeping(desk)
  await makeScore(desk, 'Aria')
  await desk.keyboard.press('n')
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
  for (const key of ['e', 'n', 'g']) await desk.keyboard.press(key)
  await toLibrary(desk)
  await kept(desk, 'Aria')

  await phone.getByRole('link', { name: /Aria/ }).click()
  await phone.locator('.systems svg').first().waitFor()
  for (const key of ['e', 'n', 'a']) await phone.keyboard.press(key)
  await toLibrary(phone)
  await phone.getByText('Waiting for the network.').waitFor()
  assert.equal(await firstNote(phone, 'Aria'), 'A5')

  await phone.context().setOffline(false)
  await phone.getByText('A second copy made.').waitFor({ timeout: 60_000 })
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

test(
  'a passkey that was read back holds the secret, and brings everything back to a cleared browser',
  chromiumOnly('only Chromium gives a test a passkey'),
  async () => {
    const page = await device()
    await authenticator(page, { hasPrf: true })

    await findPlace(page)
    await page.getByRole('button', { name: 'Keep my scores here' }).click()
    await page.getByRole('button', { name: 'Add a passkey' }).click()
    await inPanel(page, 'Kept at the place.').waitFor()
    const words = await page.locator('.words-to-save li').allInnerTexts()
    assert.equal(words.length, 0)
    await page.getByRole('button', { name: 'Show the words' }).click()
    await page.locator('.words-to-save li').nth(23).waitFor()
    await closePanel(page)
    await makeScore(page, 'Aria')
    await page.keyboard.press('n')
    await page.keyboard.press('c')
    await toLibrary(page)
    await kept(page, 'Aria')

    await clearStorage(page)
    await findPlace(page)
    await page.getByRole('button', { name: 'Get my scores back' }).click()
    await page.getByRole('button', { name: 'Use a passkey' }).click()
    await inPanel(page, 'Kept at the place.').waitFor()
    await closePanel(page)
    await kept(page, 'Aria')
    assert.equal(await firstNote(page, 'Aria'), 'C6')
  },
)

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
  for (const key of ['n', 'c']) await desk.keyboard.press(key)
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
  await desk.keyboard.press('n')
  await desk.keyboard.press('c')
  await toLibrary(desk)
  await kept(desk, 'Aria')

  await openScore(desk, 'Aria')
  for (const key of ['e', 'n', 'g']) await desk.keyboard.press(key)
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
  for (const key of ['e', 'n', 'g']) await desk.keyboard.press(key)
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
  for (const key of ['e', 'n', 'g']) await desk.keyboard.press(key)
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
    await desk.keyboard.press('n')
    await desk.keyboard.press('c')
    await toLibrary(desk)
    await kept(desk, title)
  }
  const phone = await device()
  await getBack(phone, words)
  await kept(phone, 'Aria')
  await kept(phone, 'Bourrée')

  await desk.getByRole('button', { name: 'New list' }).click()
  await desk.getByLabel('Name of a new list').fill('Evening')
  await desk.getByRole('button', { name: 'Make', exact: true }).click()
  for (const title of ['Aria', 'Bourrée']) {
    await desk.getByRole('button', { name: `Add ${title}` }).click()
  }
  const inList = (title: string) =>
    desk.getByRole('button', { name: `Move ${title}`, exact: true })
  const syncDesk = () =>
    desk.evaluate(() => window.dispatchEvent(new Event('online')))
  // Deletes Aria on the phone, and waits until the place has been told.
  const deleteAria = async () => {
    const { rev = 0 } = await stored(phone, 'Aria')
    await deleteScore(phone, 'Aria')
    await until(async () => (await stored(phone, 'Aria')).rev === rev + 1)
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
  await second.getByText('A change waits for the open score.').waitFor()
  await second.getByRole('link', { name: /^Aria/ }).waitFor()
  await second.close()

  await toLibrary(desk)
  await desk
    .getByRole('region', { name: 'Deleted' })
    .getByText('Deleted “Aria”.')
    .waitFor()
  await desk
    .getByRole('link', { name: /^Evening/ })
    .getByText('1 score')
    .waitFor()
  await assertListed(desk)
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
  const mark = row(desk, 'Aria').getByRole('img', { name: 'Kept at the place' })
  assert.equal(await mark.count(), 0)
  await desk.evaluate(() => window.dispatchEvent(new Event('go on')))
  await syncDue(desk)
  await sends.held
  assert.equal(await mark.count(), 0)
  sends.release()
  await kept(desk, 'Aria')
  assert.equal((await stored(desk, 'Aria')).rev, rev + 2)
})

// Has a device's library say that a score was deleted three days ago, which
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
              const deleted = Date.now() - 3 * 24 * 60 * 60 * 1000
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
  await desk.getByText('Waiting for the network.').waitFor()
  const { id } = await storedScore(desk, 'Aria')
  await deleteScore(desk, 'Aria')
  await deletedLongAgo(desk, 'Aria')

  // The next start clears it, but for the note that the place is to be told.
  await desk.reload()
  await desk.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  assert.deepEqual(await keptOf(desk, id), ['noted'])
  await desk.context().unroute(isOfPlace)
  await askNow(desk)
  await desk.getByText('Kept at the place.').waitFor()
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
  await desk.getByRole('button', { name: 'Delete for good' }).click()
  await desk.getByRole('button', { name: 'Yes, delete' }).click()
  await desk.getByText('Deleted “Aria”.').waitFor({ state: 'detached' })
  assert.deepEqual(await keptOf(desk, id), ['noted'])
  const later = await desk.context().newPage()
  await desk.close()
  await later.goto(address)
  await later.getByText('Waiting for the network.').waitFor()
  await later.context().unroute(isOfPlace)
  await askNow(later)
  await later.getByText('Kept at the place.').waitFor()

  await askNow(phone)
  await phone.getByText('Deleted “Aria”.').waitFor()
  await later.reload()
  await later.getByText('Kept at the place.').waitFor()
  assert.equal(await row(later, 'Aria').count(), 0)
  assert.deepEqual(await keptOf(later, id), [])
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
  const identity = await identityOf(await secretOf(words))
  const there = placeOf(place.address, identity)
  const newer = { format: 'gakufu', score: { schemaVersion: 1000 } }
  const body = await seal(
    identity.sealing,
    { id, rev: 2, kind: 'score' },
    `1\n${JSON.stringify(newer)}`,
  )
  await there.write(id, body, 1, false)

  await openScore(desk, 'Aria')
  await writeFirstNote(desk, 'g')
  await makeScore(desk, 'Bourrée')
  await toLibrary(desk)
  await kept(desk, 'Bourrée')
  await desk.getByText('Reload for a newer Gakufu.').waitFor()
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
  await desk.keyboard.press('n')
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

const askNow = (page: Page) =>
  page.evaluate(() => window.dispatchEvent(new Event('online')))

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
  for (const key of ['e', 'n', 'ArrowRight', 'd'])
    await desk.keyboard.press(key)
  await desk.keyboard.press('Escape')
  await until(async () => (await stored(desk, 'Aria')).rev === 2)
  await askNow(phone)
  await until(async () => (await stored(phone, 'Aria')).rev === 2)
  await turnsOver(desk)
  const drawn = () => desk.locator('.systems').innerHTML()
  const before = await drawn()
  await changeFirstNote(phone, 'Aria', 'g')

  // A second tab of the desk's browser opens, and syncs.
  const second = await desk.context().newPage()
  await second.goto(address)
  await second.getByText('Kept at the place.').waitFor()
  assert.equal(firstNoteOf(await storedScore(second, 'Aria')), 'G5')
  await until(async () => (await drawn()) !== before)

  // To undo the desk's own edit would take the phone's back with it.
  await desk.keyboard.press('u')
  await desk.getByText('Nothing to undo.').waitFor()
  await writeFirstNote(desk, 'a')
  await kept(desk, 'Aria')
  await turnsOver(desk)
  assert.deepEqual(await copiesOf(desk, 'Aria'), ['Aria'])
  const { rev } = await stored(desk, 'Aria')
  assert.equal(rev, 4)
  await askNow(phone)
  await until(async () => (await stored(phone, 'Aria')).rev === rev)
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
  for (const key of ['e', 'n', 'a']) await desk.keyboard.press(key)
  await untilFirstNote(desk, 'Aria', 'A5')
  await desk.context().setOffline(false)
  await until(async () => (await stored(desk, 'Aria')).rev === 3)
  await toLibrary(desk)
  await desk.getByText('A second copy made.').waitFor()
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

test('another device’s change to an open score waits while something is typed or the score plays, nothing says that the score is kept meanwhile, and it is taken once that ends', async () => {
  const { desk, phone } = await twoWith('Aria')
  const second = await desk.context().newPage()
  await second.goto(address)
  await kept(second, 'Aria')
  await openScore(desk, 'Aria')
  const waits = second.getByText('A change waits for the open score.')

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
    assert.equal(await second.getByText('Kept at the place.').count(), 0)
    assert.equal(
      await row(second, 'Aria')
        .getByRole('img', { name: 'Kept at the place' })
        .count(),
      0,
    )
    assert.equal(firstNoteOf(await storedScore(desk, 'Aria')), was)
    await end()
    // The desk's own tab asks again, with nothing done to have it to.
    await untilFirstNote(desk, 'Aria', note)
    await kept(second, 'Aria')
    await second.getByText('Kept at the place.').waitFor()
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

  await desk.getByRole('button', { name: 'This score' }).click()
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
  await until(async () => (await stored(desk, 'Copy of Aria')).rev === 2)
  await askNow(phone)
  await phone.getByText('Deleted “Copy of Aria”.').waitFor()

  await desk.getByRole('button', { name: 'More for Aria' }).first().click()
  await desk.getByRole('menuitem', { name: 'Part as a new score' }).click()
  const form = desk.getByRole('dialog', { name: 'Part as a new score' })
  await form.getByLabel('Instrument').selectOption('Piano')
  await form.getByRole('button', { name: 'Make a score' }).click()
  await desk.locator('.score-name h1').getByText('Aria (piano)').waitFor()
  await until(async () => (await stored(desk, 'Aria (piano)')).rev === 1)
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
  for (const key of ['e', 'n', 'g']) await desk.keyboard.press(key)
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
  await desk.keyboard.press('n')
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

test('leaving a place ends the send another tab has under way, and lets no tab send again', async () => {
  // A place chosen in one tab is the other tab's too.
  const desk = await device()
  const second = await desk.context().newPage()
  await second.goto(address)
  await second.getByRole('heading', { name: 'Gakufu' }).waitFor()
  for (const page of [desk, second]) await page.clock.install()
  await startKeeping(desk)
  await second.getByText('Kept at the place.').waitFor()

  // The second tab is sending the first of two scores when the first
  // tab leaves.
  const sends = await holdSends(desk.context())
  const made = requestsOf(desk.context())
  for (const title of ['Aria', 'Bourrée']) {
    await makeScore(second, title)
    await second.keyboard.press('n')
    await second.keyboard.press('c')
    await toLibrary(second)
  }
  await sends.held
  await openPanel(desk)
  await desk.getByRole('button', { name: 'Leave the place' }).click()
  await desk.getByLabel('Address').waitFor()
  const before = made.length
  sends.release()

  // Left in one tab, the place is left in the other, and a score made or
  // changed in either goes nowhere.
  await second.getByRole('button', { name: 'Options' }).click()
  await second.getByText('This browser', { exact: true }).waitFor()
  await second.keyboard.press('Escape')
  await openScore(second, 'Aria')
  await writeFirstNote(second, 'g')
  await closePanel(desk)
  await makeScore(desk, 'Courante')
  await desk.keyboard.press('n')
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
  await first.keyboard.press('n')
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
  await first.getByText('Kept at the place.').waitFor()
})

test('a place just chosen is named and can be left while it is first asked', async () => {
  const page = await device()
  const asking = await holdAsking(page)
  await findPlace(page)
  await page.getByRole('button', { name: 'Keep my scores here' }).click()
  const words = await page.locator('.words-to-save li').allInnerTexts()
  await page.getByLabel('The words, typed back').fill(words.join(' '))
  await page.getByRole('button', { name: 'Start keeping' }).click()
  await asking.held
  await inPanel(page, 'Asking the place.').waitFor()
  await inPanel(page, 'The test’s place').waitFor()
  await page.getByRole('button', { name: 'Leave the place' }).waitFor()
  asking.release()
  await inPanel(page, 'Kept at the place.').waitFor()
})

test('words the place has nothing for bring no scores back and choose no place, and each step leads back to the one before', async () => {
  const page = await device()
  await findPlace(page)
  await page.getByRole('button', { name: 'Get my scores back' }).click()
  await page.getByLabel('The 24 words').fill(`${'abandon '.repeat(23)}art`)
  await page.getByRole('button', { name: 'Get my scores back' }).click()
  await page
    .getByRole('alert')
    .getByText('This place has nothing for those words.')
    .waitFor()
  assert.equal(
    await page.evaluate(() => localStorage.getItem('gakufu.place')),
    null,
  )

  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.getByRole('button', { name: 'Keep my scores here' }).click()
  await page.locator('.words-to-save li').nth(23).waitFor()
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.getByLabel('Address').waitFor()

  // Closed with the words on show, the panel opens without them.
  await page.getByLabel('Address').fill(place.address)
  await page.getByRole('button', { name: 'Find it' }).click()
  await page.getByRole('button', { name: 'Keep my scores here' }).click()
  await page.locator('.words-to-save li').nth(23).waitFor()
  await closePanel(page)
  await openPanel(page)
  await page.getByLabel('Address').waitFor()
  assert.equal(await page.locator('.words-to-save li').count(), 0)
})

test('a place that takes no one new says so before it is taken, and is not chosen', async (t) => {
  const full = await startOnNode()
  t.after(() => full.stop())
  const first = await device()
  await startKeeping(first, full.address)

  const friend = await device()
  await findPlace(friend, full.address)
  await friend.getByRole('button', { name: 'Keep my scores here' }).click()
  const words = await friend.locator('.words-to-save li').allInnerTexts()
  await friend.getByLabel('The words, typed back').fill(words.join(' '))
  await friend.getByRole('button', { name: 'Start keeping' }).click()
  await friend
    .getByRole('alert')
    .getByText('The place takes no one new.')
    .waitFor()
  assert.equal(
    await friend.evaluate(() => localStorage.getItem('gakufu.place')),
    null,
  )
})

test('the words bring a person back on another device before any score has been sent', async () => {
  const desk = await device()
  const sent = requestsOf(desk.context())
  const words = await startKeeping(desk)
  const phone = await device()
  await getBack(phone, words)
  assert.deepEqual(
    sent
      .filter(
        ({ origin, path }) => origin === place.address && path !== '/v1/place',
      )
      .map(({ method, path }) => `${method} ${path}`),
    ['PUT /v1/library', 'GET /v1/library'],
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
  await inPanel(page, 'This browser is too old for a place.').waitFor()
  assert.equal(await page.getByLabel('Address').count(), 0)
})

test('what fails unforeseen is said, in the panel and by syncing, and nothing says that the scores are kept', async () => {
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
  await findPlace(desk)
  await desk.getByRole('button', { name: 'Keep my scores here' }).click()
  const words = await desk.locator('.words-to-save li').allInnerTexts()
  await desk.getByLabel('The words, typed back').fill(words.join(' '))
  await desk.getByRole('button', { name: 'Start keeping' }).click()
  await desk
    .getByRole('alert')
    .getByText('It failed: QuotaExceededError.')
    .waitFor()

  await desk.reload()
  await startKeeping(desk)
  await desk.evaluate(() => {
    const { put } = IDBObjectStore.prototype
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === 'noted') {
        throw new DOMException('No room', 'QuotaExceededError')
      }
      return put.call(this, value, key)
    }
  })
  await makeScore(desk, 'Aria')
  await toLibrary(desk)
  await desk.getByText('Asking the place failed. Reload the page.').waitFor()
  assert.equal(await desk.getByText('Kept at the place.').count(), 0)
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
  await desk.keyboard.press('n')
  await desk.keyboard.press('c')
  await toLibrary(desk)
  await desk.clock.fastForward(4000)
  await desk.getByText('The place is down. Trying again.').waitFor()
  await turnsOver(desk)

  await desk.unroute(isOfLibrary)
  await desk.clock.fastForward(30_000)
  await kept(desk, 'Aria')
  await desk.getByText('Kept at the place.').waitFor()
})

test('leaving does not wait for a tab that never ends its sync, and a place can be chosen again', async () => {
  const desk = await device()
  await startKeeping(desk)
  await makeScore(desk, 'Aria')
  await desk.keyboard.press('n')
  await desk.keyboard.press('c')
  await toLibrary(desk)
  await kept(desk, 'Aria')
  // A second tab holds the turn to sync as one the browser suspended does.
  const second = await desk.context().newPage()
  await second.goto(address)
  await second.getByText('Kept at the place.').waitFor()
  await second.evaluate(() => {
    // Its turn is taken from it, which the browser tells it by a
    // rejection.
    navigator.locks
      .request('gakufu-place', () => new Promise(() => {}))
      .catch(() => undefined)
  })

  await openPanel(desk)
  await desk.getByRole('button', { name: 'Leave the place' }).click()
  await desk.getByLabel('Address').waitFor()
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
    await desk.keyboard.press('n')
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

// What the foot of the library says of the place, where it is these words.
function footSays(page: Page, words: string) {
  return page.locator('p.at-risk[role="status"]').filter({ hasText: words })
}

test('a library that takes more than one turn to send is sent turn by turn to a store made again: each score once, and nothing says kept until every score is', async (t) => {
  const desk = await device()
  await storeScores(desk, 150)
  await startKeeping(desk)
  await notedCount(desk, 150, 1)

  // The place's address now answers from a store made again, and each
  // request costs the device's clock a second, so that a turn of two
  // minutes ends before 150 scores are sent.
  const madeAgain = await startOnNode({ PLACE_ADDRESS: place.address })
  t.after(() => madeAgain.stop())
  await desk.clock.install()
  const asked: string[] = []
  const sent: string[] = []
  let saidKeptWhileSending = 0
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
      saidKeptWhileSending += await footSays(desk, 'Kept at the place.').count()
    }
    await desk.clock.fastForward(1000)
    await route.continue({
      url: request.url().replace(place.address, madeAgain.address),
    })
  })
  await desk.evaluate(() => window.dispatchEvent(new Event('online')))
  await footSays(desk, 'Asking the place.').waitFor()
  await footSays(desk, 'Kept at the place.').waitFor({ timeout: 120_000 })

  // Two turns, each of which asked what changed and then sent scores.
  assert.deepEqual(asked, ['list', 'scores', 'list', 'scores'])
  assert.equal(sent.length, 150)
  assert.equal(new Set(sent).size, 150)
  assert.equal(saidKeptWhileSending, 0)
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
  await footSays(desk, 'The place is full.').waitFor({ timeout: 120_000 })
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
  await page.keyboard.press('n')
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
  await desk.keyboard.press('n')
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

// Gives a page a passkey authenticator of Chromium's own, for a test.
async function authenticator(page: Page, options: { hasPrf: boolean }) {
  const chromium = await page.context().newCDPSession(page)
  await chromium.send('WebAuthn.enable')
  const { authenticatorId } = await chromium.send(
    'WebAuthn.addVirtualAuthenticator',
    {
      options: {
        protocol: 'ctap2',
        ctap2Version: 'ctap2_1',
        transport: 'internal',
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        hasPrf: options.hasPrf,
      },
    },
  )
  return { chromium, authenticatorId }
}

test(
  'a passkey that gives no bytes, and a prompt that is refused, leave no place used and the words to type back',
  chromiumOnly('only Chromium gives a test a passkey'),
  async () => {
    const page = await device()
    const made = requestsOf(page.context())
    const { chromium, authenticatorId } = await authenticator(page, {
      hasPrf: false,
    })
    const toPlace = () =>
      made
        .filter(({ origin }) => origin === place.address)
        .map(({ path }) => path)
    const chosen = () =>
      page.evaluate(() => localStorage.getItem('gakufu.place'))

    await findPlace(page)
    await page.getByRole('button', { name: 'Keep my scores here' }).click()
    await page.getByRole('button', { name: 'Add a passkey' }).click()
    await page
      .getByRole('alert')
      .getByText('This passkey can’t bring scores back. Use the words.')
      .waitFor()
    assert.equal(await chosen(), null)
    assert.deepEqual(toPlace(), ['/v1/place'])

    await chromium.send('WebAuthn.setUserVerified', {
      authenticatorId,
      isUserVerified: false,
    })
    await page.getByRole('button', { name: 'Add a passkey' }).click()
    await page.getByRole('alert').getByText('No passkey was used.').waitFor()
    assert.equal(await chosen(), null)
    assert.deepEqual(toPlace(), ['/v1/place'])

    const words = await page.locator('.words-to-save li').allInnerTexts()
    await page.getByLabel('The words, typed back').fill(words.join(' '))
    await page.getByRole('button', { name: 'Start keeping' }).click()
    await inPanel(page, 'Kept at the place.').waitFor()
  },
)

test(
  'once its passkey is gone from the keychain, adding one asks for the words',
  chromiumOnly('only Chromium gives a test a passkey'),
  async () => {
    const page = await device()
    const { chromium, authenticatorId } = await authenticator(page, {
      hasPrf: true,
    })
    await findPlace(page)
    await page.getByRole('button', { name: 'Keep my scores here' }).click()
    const words = await page.locator('.words-to-save li').allInnerTexts()
    await page.getByRole('button', { name: 'Add a passkey' }).click()
    await inPanel(page, 'Kept at the place.').waitFor()

    await chromium.send('WebAuthn.clearCredentials', { authenticatorId })
    await page.reload()
    await openPanel(page)
    await page.getByRole('button', { name: 'Add a passkey' }).click()
    await page.getByRole('alert').getByText('No passkey was used.').waitFor()
    await page.getByLabel('The 24 words').fill(words.join(' '))
    await page.getByRole('button', { name: 'Add the passkey' }).click()
    await page.getByText('Passkey added.').waitFor()
  },
)

test(
  'a place with no room for another passkey is said to be full, not down',
  chromiumOnly('only Chromium gives a test a passkey'),
  async () => {
    const page = await device()
    await authenticator(page, { hasPrf: true })
    await startKeeping(page)
    await page.route(`${place.address}/v1/keys/*`, (route) =>
      route.fulfill({
        status: 507,
        headers: { 'Access-Control-Allow-Origin': '*' },
        json: {
          error: 'This key has no room for another passkey here',
          protocol: 1,
        },
      }),
    )
    await openPanel(page)
    await page.getByRole('button', { name: 'Add a passkey' }).click()
    await page.getByRole('alert').getByText('The place is full.').waitFor()
  },
)

test(
  'the words shown are those of the person who has the place now, though another tab began anew there since',
  chromiumOnly('only Chromium gives a test a passkey'),
  async () => {
    const page = await device()
    await authenticator(page, { hasPrf: true })
    const words = await startKeeping(page)

    // A second tab leaves the place, and takes it as someone else.
    const second = await page.context().newPage()
    await authenticator(second, { hasPrf: true })
    await second.goto(address)
    await second.getByText('Kept at the place.').waitFor()
    await openPanel(second)
    await second.getByRole('button', { name: 'Leave the place' }).click()
    await second.getByLabel('Address').fill(place.address)
    await second.getByRole('button', { name: 'Find it' }).click()
    await second.getByRole('button', { name: 'Keep my scores here' }).click()
    await second.getByRole('button', { name: 'Add a passkey' }).click()
    await inPanel(second, 'Kept at the place.').waitFor()
    await second.getByRole('button', { name: 'Show the words' }).click()
    const shown = second.locator('.words-to-save li')
    await shown.nth(23).waitFor()
    assert.notEqual((await shown.allInnerTexts()).join(' '), words)

    // The first tab still had the first person's secret. The second's
    // passkey is on a key that the first has not.
    await openPanel(page)
    await page.getByRole('button', { name: 'Show the words' }).click()
    await page.getByRole('alert').getByText('No passkey was used.').waitFor()
    assert.equal(await page.locator('.words-to-save li').count(), 0)
  },
)
