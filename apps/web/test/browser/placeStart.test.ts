// Syncing: starting it, and a score that is made, edited, or listed on two
// devices.

import assert from 'node:assert/strict'
import { stat } from 'node:fs/promises'
import { test } from 'node:test'
import { makeList } from './begun.ts'
import { address, newContext } from './app.ts'
import { openSounds } from './editorPage.ts'
import { storedScore } from './savedScore.ts'
import { inTrash, openTrash } from './trash.ts'
import {
  TONES,
  assertListed,
  atRev,
  bringCode,
  clearStorage,
  deleteScore,
  device,
  firstNote,
  firstNoteOf,
  getBack,
  inPanel,
  kept,
  keptByItself,
  makeScore,
  nameServer,
  openPanel,
  openScore,
  place,
  requestsOf,
  row,
  startKeeping,
  stored,
  syncedUntil,
  toLibrary,
  typeAsked,
} from './placePage.ts'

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
  await page.getByRole('button', { name: 'More', exact: true }).click()
  await page.getByRole('button', { name: /^Syncing/ }).waitFor()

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
  await keptByItself(again, 'Aria')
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

  await makeList(desk, 'Evening', 'Aria', 'Bourrée')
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
  await keptByItself(phone, 'Aria')
  await syncDesk()
  await inList('Aria').waitFor()
  assert.deepEqual(await desk.locator('ol.rows .title').allTextContents(), [
    'Aria',
    'Bourrée',
  ])

  // Read in the list, a score is held open as one opened by itself is.
  await desk.getByRole('button', { name: 'Read', exact: true }).click()
  await desk.locator('.list-steps').getByText('1 of 2').waitFor()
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
