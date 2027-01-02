// Syncing a song, what is deleted and put back, and a score that is open
// while another device changes it.

import { odeToJoy } from '@gakufu/core'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { placeOf } from '@gakufu/place'
import type { Page } from 'playwright'
import { seal } from '../../../../packages/place/src/sealing.ts'
import { address } from './app.ts'
import { firstVoice, linkTo, openSample, stopClockIn } from './editorPage.ts'
import { keptOf, storedScore } from './savedScore.ts'
import {
  deleteForGood,
  emptyTrash,
  inTrash,
  openTrash,
  trashOf,
} from './trash.ts'
import {
  OPEN,
  askNow,
  assertListed,
  atRev,
  changeFirstNote,
  copiesOf,
  deleteScore,
  deletedLongAgo,
  device,
  firstNote,
  firstNoteOf,
  footSays,
  getBack,
  holdAsking,
  holdSends,
  kept,
  keptByItself,
  leaveCopy,
  makeList,
  makeScore,
  notedCount,
  openScore,
  personOf,
  place,
  requestsOf,
  row,
  startKeeping,
  storeScores,
  stored,
  syncDue,
  synced,
  toLibrary,
  turnsOver,
  twoWith,
  until,
  untilFirstNote,
  writeFirstNote,
} from './placePage.ts'

test('a song is on the other device with its mark, and open there it takes a change that comes right after a press as soon as the press is over, which closes the chord that was pressed', async () => {
  const desk = await device()
  const words = await startKeeping(desk)
  await desk.getByRole('button', { name: 'New', exact: true }).click()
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
  await phone.getByRole('link', { name: /^Paper Kites/ }).click()
  await phone.locator('.song .words').getByText('Paper kites').waitFor()

  await desk.getByRole('link', { name: /^Paper Kites/ }).click()
  await desk.getByRole('button', { name: 'Up a semitone' }).click()
  await toLibrary(desk)
  await kept(desk, 'Paper Kites')
  // The change comes right after a press, and is taken once that is over,
  // with nothing more done to have the phone ask.
  await phone.locator('.song .chord').getByText('G').click()
  const pressed = phone.getByRole('dialog', { name: 'Chord' })
  await pressed.waitFor()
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
  await row(phone, 'Aria').waitFor({ state: 'detached' })
  assert.equal(await trashOf(phone).count(), 0)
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

test('a sample or a linked score stored again after it was deleted for good is a score of its own, and the first one is gone from the other device, whether the place was told of the deletion before or not', async () => {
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
  await desk.getByRole('button', { name: 'New', exact: true }).click()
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
  await row(phone, 'Aria').waitFor({ state: 'detached' })
  assert.equal(await row(phone, 'Jingle Bells').count(), 1)
  assert.equal(await trashOf(phone).count(), 0)
})

test('a score deleted for good is gone from the trash of the other device too, as the question says before', async () => {
  const { desk, phone } = await twoWith('Aria')
  const { rev = 0 } = await stored(desk, 'Aria')
  await deleteScore(desk, 'Aria')
  await atRev(desk, 'Aria', rev + 1)
  await askNow(phone)
  await openTrash(phone)
  await inTrash(phone, 'Aria').waitFor()

  await openTrash(desk)
  const thing = inTrash(desk, 'Aria')
  await thing.getByRole('button', { name: 'Delete for good' }).click()
  await thing
    .getByText('It goes from your other devices too. This can’t be undone.')
    .waitFor()
  await thing.getByRole('button', { name: 'Yes, delete' }).click()
  await thing.waitFor({ state: 'detached' })
  await synced(desk)

  await askNow(phone)
  await trashOf(phone).waitFor({ state: 'detached' })
  assert.equal(await row(phone, 'Aria').count(), 0)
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

test('a copy a page left that the browser has no room for is not tried again and again, and is stored once there is room', async () => {
  const desk = await device()
  await startKeeping(desk)
  await makeScore(desk, 'Aria')
  await toLibrary(desk)
  await kept(desk, 'Aria')
  await turnsOver(desk)
  // A full browser gives a write up, and says why to its transaction alone.
  const beFull = () => {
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
  }
  // The page that is open has no room either: it would store the copy
  // itself if it read the library before it is gone.
  await desk.evaluate(beFull)
  await desk.addInitScript(beFull)
  await leaveCopy(desk, 'Aria', 'Aria in G')
  await desk.clock.install()
  await desk.reload()
  await row(desk, 'Aria').waitFor()
  await turnsOver(desk)
  const refused = () =>
    desk.evaluate(
      () => (window as unknown as { state: { refused: number } }).state.refused,
    )
  // Seconds of the page's clock, each with what it brings on done: a try that
  // it brought is in the storage before the score is read there.
  const secondsPass = async (count: number) => {
    for (let second = 0; second < count; second += 1) {
      await desk.clock.runFor(1000)
      await stored(desk, 'Aria')
    }
  }
  // What follows the first sync asks for the library too, a few times, and
  // then half a minute goes by with no try.
  await secondsPass(10)
  const before = await refused()
  assert.ok(before > 0)
  await secondsPass(30)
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

// The editor has the score's lock again only once the page is told to go on,
// as where another tab is slow to let go of it. Gives what tells it.
async function slowToTake(page: Page): Promise<() => Promise<unknown>> {
  await page.evaluate((open) => {
    const goneOn = new Promise((resolve) =>
      window.addEventListener('go on', resolve, { once: true }),
    )
    const request = navigator.locks.request.bind(navigator.locks)
    Object.defineProperty(navigator.locks, 'request', {
      value: (
        name: string,
        options: LockOptions,
        callback: LockGrantedCallback<unknown>,
      ) =>
        request(name, options, async (lock) => {
          if (name.startsWith(open) && options.mode === 'shared') await goneOn
          return callback(lock)
        }),
    })
  }, OPEN)
  return () => page.evaluate(() => window.dispatchEvent(new Event('go on')))
}

test('a key pressed while another device’s change is taken edits nothing and says why, so that no edit is lost under the change, and the next one is made on it', async () => {
  const { desk, phone } = await twoWith('Aria')
  await openScore(desk, 'Aria')
  for (const key of ['e', 'Home', 'n']) await desk.keyboard.press(key)
  await changeFirstNote(phone, 'Aria', 'g')
  await turnsOver(desk)
  const goOn = await slowToTake(desk)
  await askNow(desk)
  await untilFirstNote(desk, 'Aria', 'G5')
  await desk.keyboard.press('a')
  const refusal = desk.getByText('Taking a change from another device.')
  await refusal.waitFor()
  await goOn()
  await refusal.waitFor({ state: 'detached' })
  // The next note is the one after the phone's.
  await desk.keyboard.press('b')
  await toLibrary(desk)
  await kept(desk, 'Aria')
  const score = await storedScore(desk, 'Aria')
  assert.deepEqual([firstNoteOf(score), firstNoteOf(score, 1)], ['G5', 'B5'])
  assert.deepEqual(await copiesOf(desk, 'Aria'), ['Aria'])
})

test('a word typed while another device’s change is taken stays in its box, and is kept on that change', async () => {
  const { desk, phone } = await twoWith('Aria')
  await openScore(desk, 'Aria')
  for (const key of ['e', 'Home', 'w']) await desk.keyboard.press(key)
  const box = desk.locator('.text-entry')
  // The box stays as it loses the keyboard, as a phone's keyboard is put away.
  await box.blur()
  await changeFirstNote(phone, 'Aria', 'g')
  await turnsOver(desk)
  const goOn = await slowToTake(desk)
  await askNow(desk)
  await untilFirstNote(desk, 'Aria', 'G5')
  await box.fill('la')
  await box.blur()
  await goOn()
  await desk.getByText('Taking a change').waitFor({ state: 'detached' })
  assert.equal(await box.inputValue(), 'la')
  await box.press('Enter')
  await toLibrary(desk)
  await kept(desk, 'Aria')
  const score = await storedScore(desk, 'Aria')
  assert.equal(firstNoteOf(score), 'G5')
  assert.deepEqual(firstVoice(score, 0)?.[0]?.lyrics, [
    { verse: 1, text: 'la' },
  ])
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
    await keptByItself(second, 'Aria')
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
  await keptByItself(desk, 'Copy of Aria')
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
  await desk.getByRole('menuitem', { name: 'Turn into…' }).click()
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

test('a page that is hidden sends an edit at once, and a change made in the library right before, though it is never run again', async () => {
  const { desk } = await twoWith('Aria')
  await turnsOver(desk)
  await openScore(desk, 'Aria')
  await turnsOver(desk)
  // No timer of the page's fires from here on, as in a page that is frozen.
  await desk.clock.install()
  await desk.clock.pauseAt(Date.now() + 60_000)
  await turnsOver(desk)
  const sent = () =>
    desk.waitForRequest(
      (request) =>
        request.method() === 'PUT' && request.url().startsWith(place.address),
    )
  const turnTo = (isInView: boolean) =>
    desk.evaluate(
      (value) => {
        Object.defineProperty(document, 'visibilityState', {
          configurable: true,
          value,
        })
        document.dispatchEvent(new Event('visibilitychange'))
      },
      isInView ? 'visible' : 'hidden',
    )
  const edit = sent()
  for (const key of ['e', 'Home', 'n', 'g']) await desk.keyboard.press(key)
  await turnTo(false)
  await edit
  await until(async () => (await stored(desk, 'Aria')).rev === 2)
  assert.equal(firstNoteOf(await storedScore(desk, 'Aria')), 'G5')

  await turnTo(true)
  await toLibrary(desk)
  await turnsOver(desk)
  await desk.getByRole('button', { name: 'More for Aria' }).click()
  await desk.getByRole('menuitem', { name: 'Duplicate' }).click()
  await row(desk, 'Copy of Aria').waitFor()
  const copy = sent()
  await turnTo(false)
  await copy
  await until(async () => (await stored(desk, 'Copy of Aria')).rev === 1)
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
