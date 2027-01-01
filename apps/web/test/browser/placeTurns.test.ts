// Syncing: what fails or has no room, how often the server is asked, and
// the turns the tabs of a browser take.

import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { placeOf } from '@gakufu/place'
import { chromiumOnly } from '@gakufu/test-browser'
import type { Route } from 'playwright'
import {
  someoneAt,
  startOnNode,
} from '../../../../services/place/test/testPlace.ts'
import { address, newContext } from './app.ts'
import { fingerOn, openApp as openPhone } from './phonePage.ts'
import { storedScore } from './savedScore.ts'
import { emptyTrash } from './trash.ts'
import {
  OPEN,
  askNow,
  bringCode,
  closePanel,
  deleteScore,
  device,
  firstNote,
  footSays,
  getBack,
  holdSends,
  inPanel,
  kept,
  keptByItself,
  locks,
  makeScore,
  nameServer,
  notedCount,
  openPanel,
  openScore,
  options,
  personOf,
  place,
  requestsOf,
  row,
  startKeeping,
  stopSyncing,
  storeScores,
  suspendWhileReplacing,
  syncLine,
  synced,
  toLibrary,
  turnsOver,
  typeAsked,
  until,
  writeFirstNote,
} from './placePage.ts'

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
  await keptByItself(phone, 'Aria')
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
  await keptByItself(desk, 'Aria')
})

test('a place that fails is said to be down, and one that is not reached to be waited for, and either is tried again, and is not said to have refused', async () => {
  const desk = await device()
  await startKeeping(desk)
  await desk.clock.install()
  const isOfLibrary = ({ origin, pathname }: URL) =>
    origin === place.address && pathname.startsWith('/v1/library')
  const failures: [
    title: string,
    says: string,
    fail: (route: Route) => void,
  ][] = [
    [
      'Aria',
      'Not synced yet. The server is down. Trying again.',
      (route) =>
        route.fulfill({
          status: 500,
          headers: { 'Access-Control-Allow-Origin': '*' },
          json: { error: 'The place failed', protocol: 1 },
        }),
    ],
    [
      'Bourrée',
      'Not synced yet. Waiting for the network.',
      (route) => route.abort(),
    ],
  ]
  for (const [title, says, fail] of failures) {
    await desk.route(isOfLibrary, fail)
    await makeScore(desk, title)
    await desk.keyboard.press('c')
    await toLibrary(desk)
    await desk.clock.fastForward(4000)
    await desk.getByText(says).waitFor()
    await turnsOver(desk)

    await desk.unroute(isOfLibrary)
    await desk.clock.fastForward(30_000)
    await keptByItself(desk, title)
    await synced(desk)
  }
})

test('what a tab that is gone had not sent is sent by another that is open', async () => {
  const desk = await device()
  await startKeeping(desk)
  // Every timer of the page's goes by the test's clock.
  await desk.clock.install()
  await desk.reload()
  await synced(desk)
  const second = await desk.context().newPage()
  await second.route(
    ({ origin }) => origin === place.address,
    (route) => route.abort(),
  )
  await second.goto(address)
  await makeScore(second, 'Aria')
  await toLibrary(second)
  await row(second, 'Aria').waitFor()
  await second.close()

  // The tab finds it as it next asks the place, once a minute, and sends it
  // half a minute after that.
  await turnsOver(desk)
  const asked = desk.waitForResponse(`${place.address}/v1/library?*`)
  await desk.clock.fastForward(60_000)
  await asked
  await turnsOver(desk)
  await desk.clock.fastForward(30_000)
  await keptByItself(desk, 'Aria')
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

  // A tab behind another draws slowly.
  await desk.bringToFront()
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
  await keptByItself(desk, 'Aria')
  await keptByItself(desk, 'Bourrée')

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
