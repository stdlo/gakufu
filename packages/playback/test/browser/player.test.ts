import assert from 'node:assert/strict'
import { after, afterEach, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { launch } from '@gakufu/test-browser'
import type { Browser, Page } from 'playwright'
import { createServer, type ViteDevServer } from 'vite'
import { sampledSounds } from '../../samples/plugin.ts'
import type {} from './page.ts'

let server: ViteDevServer
let browser: Browser

before(async () => {
  server = await createServer({
    root: fileURLToPath(new URL('../..', import.meta.url)),
    configFile: false,
    logLevel: 'warn',
    plugins: [sampledSounds()],
  })
  await server.listen()
  browser = await launch()
})

after(async () => {
  await browser?.close()
  await server?.close()
})

// A test's pages are closed when it ends, so the next has the browser to
// itself: every page left open keeps running the app.
afterEach(async () => {
  await Promise.all(browser.contexts().map((context) => context.close()))
})

async function openPage(): Promise<{ page: Page; errors: string[] }> {
  const page = await browser.newPage()
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (['error', 'warning'].includes(message.type())) {
      errors.push(`${message.text()} ${message.location().url}`)
    }
  })
  const base = server.resolvedUrls?.local[0] ?? ''
  await page.goto(`${base}test/browser/page.html`)
  await page.waitForFunction(() => 'playback' in window)
  return { page, errors }
}

const observe = (page: Page) => page.evaluate(() => window.playback.observe())

// Presses Play and waits for the sound to be on. The audio clock stands
// still until the computer's sound output has started, which can take
// Firefox more than half a second.
async function play(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Play' }).click()
  await page.waitForFunction(() => window.playback.observe().contextTime > 0)
}

// Waits until the player has gone on by so many seconds of its own clock,
// the audio clock, which is not the test's.
async function audioGoesOn(page: Page, seconds: number): Promise<void> {
  const { contextTime } = await observe(page)
  await page.waitForFunction(
    (reached) => window.playback.observe().contextTime >= reached,
    contextTime + seconds,
  )
}

test('two seconds of Ode to Joy reach the speakers', async (t) => {
  const { page, errors } = await openPage()
  await play(page)
  await page.waitForFunction(() => window.playback.observe().position >= 2)
  const seen = await observe(page)
  t.diagnostic(JSON.stringify(seen))
  assert.equal(seen.isPlaying, true)
  assert.ok(seen.position > 1.5 && seen.position < 2.5)
  assert.ok(seen.contextTime > 1.5)
  // At 108 the first five melody notes and two chords start by 2.22
  // seconds, with two oscillators each.
  assert.ok(seen.oscillatorsStarted >= 22)
  assert.ok(seen.peak > 0.01)
  assert.deepEqual(errors, [])
})

test('pausing holds the position in silence and playing goes on', async () => {
  const { page } = await openPage()
  await page.getByRole('button', { name: 'Play' }).click()
  await page.waitForFunction(() => window.playback.observe().position >= 1)
  await page.evaluate(() => window.playback.player.pause())
  const paused = await observe(page)
  await audioGoesOn(page, 1.2)
  const later = await observe(page)
  assert.equal(later.isPlaying, false)
  assert.equal(later.position, paused.position)
  assert.ok(later.peak < 0.001)
  await page.getByRole('button', { name: 'Play' }).click()
  await audioGoesOn(page, 0.5)
  const resumed = await observe(page)
  assert.ok(resumed.position > paused.position)
  assert.ok(resumed.peak > 0.01)
})

test('a new tempo scale changes the speed from where it is', async () => {
  const { page } = await openPage()
  await play(page)
  await page.waitForFunction(() => window.playback.observe().position >= 0.5)
  const atChange = await page.evaluate(() => {
    const { player, observe: look } = window.playback
    player.setTempoScale(0.25)
    return look()
  })
  await audioGoesOn(page, 1.5)
  const later = await observe(page)
  const moved = later.position - atChange.position
  const elapsed = later.contextTime - atChange.contextTime
  assert.ok(Math.abs(moved - elapsed * 0.25) < 0.001)
  assert.ok(later.peak > 0.01)
})

test('playback stops by itself at the end and goes back to the start', async () => {
  const { page } = await openPage()
  await page.evaluate(() => window.playback.player.play(35.2))
  await page.waitForFunction(() => window.playback.observe().isPlaying)
  await page.waitForFunction(() => !window.playback.observe().isPlaying)
  const seen = await observe(page)
  assert.equal(seen.isPlaying, false)
  assert.equal(seen.position, 0)
})

test('a listener is told when playing starts and when it stops, by a pause or at the end', async () => {
  const { page } = await openPage()
  assert.deepEqual((await observe(page)).told, [])
  await page.getByRole('button', { name: 'Play' }).click()
  await page.waitForFunction(() => window.playback.observe().isPlaying)
  assert.deepEqual((await observe(page)).told, [true])
  await page.evaluate(() => window.playback.player.pause())
  assert.deepEqual((await observe(page)).told, [true, false])
  // Pausing what is paused changes nothing, so nothing is told.
  await page.evaluate(() => window.playback.player.pause())
  assert.deepEqual((await observe(page)).told, [true, false])
  await page.evaluate(() => window.playback.player.play(35.2))
  await page.waitForFunction(() => window.playback.observe().told.length >= 4)
  assert.deepEqual((await observe(page)).told, [true, false, true, false])
})

test('a recorder takes a breath between two notes, and a piano rings on', async (t) => {
  const { page } = await openPage()
  const recorder = await page.evaluate(() =>
    window.playback.renderRun('recorder', 0.5, false),
  )
  const piano = await page.evaluate(() =>
    window.playback.renderRun('piano', 0.5, false),
  )
  t.diagnostic(JSON.stringify({ recorder, piano }))
  // Just before the second note, the first has all but stopped.
  assert.ok(recorder.join < recorder.held * 0.25)
  assert.ok(piano.join > piano.held * 0.5)
})

test('short recorder notes still have a gap between them', async (t) => {
  const { page } = await openPage()
  const eighths = await page.evaluate(() =>
    window.playback.renderRun('recorder', 0.2, false),
  )
  t.diagnostic(JSON.stringify(eighths))
  assert.ok(eighths.join < eighths.held * 0.25)
})

test('recorder notes under a slur run into each other with no breath', async (t) => {
  const { page } = await openPage()
  const slurred = await page.evaluate(() =>
    window.playback.renderRun('recorder', 0.5, true),
  )
  t.diagnostic(JSON.stringify(slurred))
  assert.ok(slurred.join > slurred.held * 0.7)
})

test('a sampled recorder takes a breath between two notes, and none under a slur', async (t) => {
  const { page } = await openPage()
  const tongued = await page.evaluate(() =>
    window.playback.renderRun('baroque-recorder', 0.5, false),
  )
  const slurred = await page.evaluate(() =>
    window.playback.renderRun('baroque-recorder', 0.5, true),
  )
  t.diagnostic(JSON.stringify({ tongued, slurred }))
  assert.ok(tongued.join < tongued.held * 0.25)
  assert.ok(slurred.join > slurred.held * 0.7)
})

// Each sound with a note its instrument plays: middle C for those made
// here.
const SOUNDS = [
  ['piano', 60],
  ['recorder', 60],
  ['guitar', 60],
  ['grand-piano', 60],
  ['nylon-guitar', 52],
  ['steel-guitar', 52],
  ['baroque-recorder', 72],
  ['flute', 72],
] as const

for (const [sound, midi] of SOUNDS) {
  test(`a ${sound} note holds and is let go without a click`, async (t) => {
    const { page } = await openPage()
    const heard = await page.evaluate(
      ([name, note]) => window.playback.render(name, [note]),
      [sound, midi] as const,
    )
    t.diagnostic(JSON.stringify(heard))
    assert.equal(heard.before, 0)
    assert.ok(heard.peak > 0.05)
    assert.ok(heard.after < 0.0001)
    assert.ok(heard.holdingJump > 0.0005)
    assert.ok(heard.releaseJump < heard.holdingJump * 1.5)
  })

  test(`twenty ${sound} notes at once do not clip`, async (t) => {
    const { page } = await openPage()
    const heard = await page.evaluate(
      (name) =>
        window.playback.render(
          name,
          [
            40, 43, 45, 48, 50, 52, 55, 57, 60, 62, 64, 67, 69, 72, 74, 76, 79,
            81, 84, 86,
          ],
        ),
      sound,
    )
    t.diagnostic(JSON.stringify(heard))
    assert.ok(heard.peak < 1)
  })
}

for (const sound of [
  'piano',
  'guitar',
  'grand-piano',
  'nylon-guitar',
  'steel-guitar',
] as const) {
  test(`a ${sound} note dies away while it is held`, async (t) => {
    const { page } = await openPage()
    const heard = await page.evaluate(
      (name) => window.playback.renderHeld(name, 57, 3),
      sound,
    )
    t.diagnostic(JSON.stringify(heard))
    assert.ok(heard.later < heard.soon * 0.8)
    assert.ok(heard.last < heard.later * 0.8)
  })
}

for (const sound of ['recorder', 'baroque-recorder', 'flute'] as const) {
  test(`a ${sound} note is as loud after six seconds as after one, with no click where its recording comes round`, async (t) => {
    const { page } = await openPage()
    const heard = await page.evaluate(
      (name) => window.playback.renderHeld(name, 76, 6),
      sound,
    )
    t.diagnostic(JSON.stringify(heard))
    assert.ok(heard.last > heard.later * 0.7)
    assert.ok(heard.last < heard.later * 1.4)
    assert.ok(heard.laterJump < heard.firstJump * 1.5)
  })
}

// Each sampled sound with a note that none of its recordings is of.
const BETWEEN_RECORDINGS = [
  ['grand-piano', 61],
  ['nylon-guitar', 53],
  ['steel-guitar', 80],
  ['baroque-recorder', 73],
  ['flute', 73],
] as const

for (const [sound, midi] of BETWEEN_RECORDINGS) {
  test(`a ${sound} note between two recordings sounds at its own pitch`, async (t) => {
    const { page } = await openPage()
    const heard = await page.evaluate(
      ([name, note]) => window.playback.renderHeld(name, note, 2),
      [sound, midi] as const,
    )
    t.diagnostic(JSON.stringify(heard))
    assert.equal(heard.pitch, midi)
  })
}

test('a sampled sound whose recordings have not been fetched plays as the sound made here', async () => {
  const { page } = await openPage()
  const [made, unfetched, fetched] = await page.evaluate(async () => [
    await window.playback.render('piano', [60]),
    await window.playback.render('grand-piano', [60], false),
    await window.playback.render('grand-piano', [60]),
  ])
  assert.deepEqual(unfetched, made)
  assert.notDeepEqual(fetched, made)
})
