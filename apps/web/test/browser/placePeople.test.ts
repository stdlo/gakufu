// Syncing: the room a person has, and what an admin does for people and for
// the features being tried.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { placeOf } from '@gakufu/place'
import type { Page } from 'playwright'
import { address } from './app.ts'
import { minuetPages, minuetScore } from './editorPage.ts'
import {
  openApp as openPhone,
  openSample as openSampleOn,
} from './phonePage.ts'
import { savedScore } from './savedScore.ts'
import {
  adminsDevice,
  askNow,
  bringCode,
  device,
  footSays,
  getBack,
  inPanel,
  kept,
  nameServer,
  openPanel,
  openPeople,
  openScore,
  options,
  original,
  people,
  personOf,
  personRow,
  requestsOf,
  row,
  startKeeping,
  stopSyncing,
  synced,
  toLibrary,
  tryOut,
  typeAsked,
} from './placePage.ts'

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

test('an admin has a feature off, on for themselves, or on for everyone, and each device follows with no request of its own, and with no network', async (t) => {
  const { page, server } = await adminsDevice(t)
  const { page: phone } = await openPhone(390, 844, 'on')
  await startKeeping(phone, server)
  // Help finds the circle for whoever is offered it.
  const hasCircle = async (on: Page) => {
    await options(on).click()
    await on.getByRole('button', { name: 'Help' }).click()
    const help = on.getByRole('dialog', { name: 'Help' })
    await help.getByRole('searchbox', { name: 'Search Help' }).fill('circle')
    await help
      .getByText(/a circle opens|Nothing here has those words/)
      .waitFor()
    const count = await help.getByText('a circle opens').count()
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
  await phone.getByRole('menuitem', { name: 'Edit' }).tap()
  await circle.tap()
  await phone.getByRole('menuitem', { name: 'Higher' }).tap()
  // It stays open for the next step, and the button is there once it closes.
  await phone.keyboard.press('Escape')
  assert.equal(await circle.count(), 1)

  await toLibrary(phone)
  await openSampleOn(phone, 'Ode to Joy')
  await phone.getByRole('button', { name: 'Play' }).waitFor()
  assert.equal(await circle.count(), 0)
  const { parts } = await savedScore(phone, 'Ode to Joy')
  const [first] = parts[0]?.staves[0]?.measures[0]?.voices[0]?.events ?? []
  assert.equal(first?.notes[0]?.step, 'F')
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
