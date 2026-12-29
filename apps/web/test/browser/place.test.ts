// Keeping scores at a place, with two browser contexts as two devices and
// a place started for the test.

import assert from 'node:assert/strict'
import { after, afterEach, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import type { Score } from '@gakufu/core'
import { chromiumOnly, launch } from '@gakufu/test-browser'
import type { Browser, BrowserContext, Page } from 'playwright'
import { createServer, type ViteDevServer } from 'vite'
import {
  startOnNode,
  type TestPlace,
} from '../../../../services/place/test/testPlace.ts'
import { savedScore } from './savedScore.ts'

let server: ViteDevServer
let browser: Browser
let place: TestPlace
let app: string

before(async () => {
  server = await createServer({
    root: fileURLToPath(new URL('../..', import.meta.url)),
    logLevel: 'warn',
  })
  await server.listen()
  app = server.resolvedUrls?.local[0] ?? ''
  place = await startOnNode({ PLACE_NAME: 'The test’s place' })
  browser = await launch()
})

after(async () => {
  await browser?.close()
  await place?.stop()
  await server?.close()
})

afterEach(async () => {
  await Promise.all(browser.contexts().map((context) => context.close()))
})

// A device: a browser with storage of its own, at the library.
async function device(): Promise<Page> {
  const page = await (await browser.newContext()).newPage()
  await page.goto(app)
  await page.getByRole('heading', { name: 'Gakufu' }).waitFor()
  return page
}

// Opens the place's panel from Options and looks the test's place up.
async function findPlace(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Options' }).click()
  await page.getByRole('button', { name: 'Place', exact: true }).click()
  await page.getByLabel('Address').fill(place.address)
  await page.getByRole('button', { name: 'Find it' }).click()
  await page.getByText('The test’s place').waitFor()
}

async function closePanel(page: Page): Promise<void> {
  await page.locator('#place').getByRole('button', { name: 'Close' }).click()
}

const inPanel = (page: Page, words: string) =>
  page.locator('#place').getByText(words)

// Takes the place as a new person, proving the 24 words by typing them
// back, and resolves with them.
async function startKeeping(page: Page): Promise<string> {
  await findPlace(page)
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

// The first note of a score as the device has it stored.
async function firstNote(page: Page, title: string): Promise<string> {
  const score: Score = await savedScore(page, title)
  const [note] =
    score.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events[0]?.notes ?? []
  return `${note?.step}${note?.octave}`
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
  const made: { origin: string; path: string; body: string }[] = []
  context.on('request', (request) => {
    const { origin, pathname } = new URL(request.url())
    const body = request.postDataBuffer()?.toString('latin1') ?? ''
    made.push({ origin, path: pathname, body })
  })
  return made
}

test('with no place chosen the app asks no other host for anything, and fetches nothing of what keeps scores at one', async () => {
  const context = await browser.newContext()
  const made = requestsOf(context)
  const page = await context.newPage()
  await page.goto(app)
  await page.getByRole('link', { name: /Ode to Joy/ }).click()
  await page.locator('.systems svg').first().waitFor()
  await page.keyboard.press('e')
  await page.keyboard.press('n')
  await page.keyboard.press('g')
  await toLibrary(page)
  await page.getByRole('button', { name: 'Options' }).click()
  await page.getByText('This browser', { exact: true }).waitFor()

  assert.deepEqual(
    made.filter(({ origin }) => origin !== new URL(app).origin),
    [],
  )
  assert.deepEqual(
    made
      .map(({ path }) => path)
      .filter((path) => /\/src\/place\/|\/packages\/place\//.test(path)),
    [],
  )
})

test('no place is used until the words shown have been typed back', async () => {
  const page = await device()
  const made = requestsOf(page.context())
  await findPlace(page)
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
    [new URL(app).origin, place.address].toSorted(),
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
    const chromium = await page.context().newCDPSession(page)
    await chromium.send('WebAuthn.enable')
    await chromium.send('WebAuthn.addVirtualAuthenticator', {
      options: {
        protocol: 'ctap2',
        ctap2Version: 'ctap2_1',
        transport: 'internal',
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        hasPrf: true,
      },
    })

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
