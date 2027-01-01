// Syncing: leaving and stopping it, the words and the codes, and a device
// that is added.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { placeOf, secretOf } from '@gakufu/place'
import { address, libraryListed } from './app.ts'
import {
  TURN,
  asKeptEarlier,
  askNow,
  atRev,
  bringCode,
  cameraOf,
  closePanel,
  device,
  getBack,
  goOnWithCode,
  holdAsking,
  holdSends,
  inPanel,
  kept,
  keptByItself,
  locks,
  makeScore,
  nameServer,
  openPanel,
  openScanner,
  openScore,
  personOf,
  place,
  requestsOf,
  saidBy,
  showCode,
  standInCamera,
  startKeeping,
  stopSyncing,
  stored,
  syncDue,
  synced,
  toLibrary,
  turnsOver,
  typeAsked,
  typeCode,
  until,
  wordsShown,
  writeFirstNote,
} from './placePage.ts'

test('leaving a place ends the send another tab has under way, and lets no tab send again', async () => {
  // A place chosen in one tab is the other tab's too.
  const desk = await device()
  const second = await desk.context().newPage()
  await second.goto(address)
  await libraryListed(second)
  for (const page of [desk, second]) await page.clock.install()
  // A tab behind another draws slowly, so each is in front while it is used.
  await desk.bringToFront()
  await startKeeping(desk)
  await second.bringToFront()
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
  await desk.bringToFront()
  await openPanel(desk)
  await stopSyncing(desk)
  const before = made.length
  sends.release()

  // Left in one tab, the place is left in the other, and a score made or
  // changed in either goes nowhere.
  await second.bringToFront()
  await second.getByRole('button', { name: 'Options' }).click()
  await second.getByRole('button', { name: 'Turn on syncing' }).waitFor()
  await second.keyboard.press('Escape')
  await openScore(second, 'Aria')
  await writeFirstNote(second, 'g')
  await desk.bringToFront()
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

  await keptByItself(second, 'Aria')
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
