// Syncing books: their pages, the lines written on them, the room they
// take, and the scan beside a score.

import assert from 'node:assert/strict'
import { readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { placeOf, roomAt } from '@gakufu/place'
import type { Page } from 'playwright'
import { seal } from '../../../../packages/place/src/sealing.ts'
import {
  newFolder,
  startOnNode,
} from '../../../../services/place/test/testPlace.ts'
import { makeList } from './begun.ts'
import { address } from './app.ts'
import { BOOK, photosOf } from './bookPages.ts'
import { goOn } from './editorPage.ts'
import { printedPdf } from './madeBook.ts'
import { deleteForGood, inTrash, openTrash } from './trash.ts'
import {
  asBeforeBesides,
  askNow,
  bookRow,
  bookSynced,
  chooseFor,
  chooseToKeep,
  closePanel,
  coloured,
  deleteScore,
  device,
  drawn,
  everyKeyOf,
  everyOf,
  getBack,
  inPanel,
  isSynced,
  keepBook,
  keepChosen,
  kept,
  linesWhen,
  notedRev,
  openBook,
  openPanel,
  openScore,
  options,
  original,
  personOf,
  pieceRow,
  place,
  readScan,
  requestsOf,
  row,
  scan,
  sendAll,
  sentAll,
  setPaid,
  startKeeping,
  syncLine,
  synced,
  syncedUntil,
  toLibrary,
  turnsOver,
  unfoldBook,
  until,
  writeLine,
  writeOnPages,
} from './placePage.ts'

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

  await makeList(phone, 'Lesson', 'Finger book')
  await toLibrary(phone)
  await chooseFor(phone, 'Lesson', 'Remove from this device')
  await isAway.waitFor()
  await chooseFor(phone, 'Lesson', 'Keep on this device')
  await isAway.waitFor({ state: 'detached' })
})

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
  await goOn(desk, 'Pages')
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
  await goOn(phone, 'Pages')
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
  await phone.getByRole('button', { name: 'Delete', exact: true }).click()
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
  await desk.getByRole('button', { name: 'More', exact: true }).click()
  await goOn(desk, 'Pages')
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

test('a deleted book can be put back while its pages are on the server, and not once neither that nor the device has them', async (t) => {
  const folder = await newFolder()
  const files = join(folder, 'files')
  const server = await startOnNode({}, join(folder, 'place.sqlite'), files)
  t.after(async () => {
    await server.stop()
    await rm(folder, { recursive: true })
  })
  const desk = await device()
  const words = await startKeeping(desk, server)
  await keepBook(desk, await scan(1))
  await bookSynced(desk, 'Finger book')
  const phone = await device()
  await getBack(phone, words, server)
  await bookSynced(phone, 'Finger book')
  await deleteScore(desk, 'Finger book')
  await until(async () => (await notedRev(desk)) === 2)

  // An older Gakufu deletes the book for good, which tells no other device so.
  const identity = await personOf(words)
  const there = placeOf(server.address, identity)
  const { changes } = await there.changes(0)
  const book = changes.find(({ id }) => id.startsWith('book.'))
  assert.ok(book)
  const rev = book.rev + 1
  const sealedAs = { id: book.id, rev, kind: 'deleted' } as const
  const word = await seal(identity.sealing, sealedAs, '')
  await there.write(book.id, word, book.rev, true)
  await askNow(phone)
  await openTrash(phone)
  const putBack = inTrash(phone).getByRole('button', { name: 'Put back' })
  await putBack.waitFor()

  for (const part of await readdir(files)) await rm(join(files, part))
  await phone.reload()
  await openTrash(phone)
  await inTrash(phone).getByText('Pages gone').waitFor()
  assert.equal(await putBack.count(), 0)
})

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
