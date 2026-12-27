import assert from 'node:assert/strict'
import { after, afterEach, before, test } from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium, type Browser, type Page } from 'playwright'
import { createServer, type ViteDevServer } from 'vite'
import type {} from './page.ts'

let server: ViteDevServer
let browser: Browser

before(async () => {
  server = await createServer({
    root: fileURLToPath(new URL('../..', import.meta.url)),
    configFile: false,
    logLevel: 'warn',
  })
  await server.listen()
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  })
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

test('two seconds of Ode to Joy reach the speakers', async (t) => {
  const { page, errors } = await openPage()
  await page.getByRole('button', { name: 'Play' }).click()
  await wait(2000)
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
  await wait(1000)
  await page.evaluate(() => window.playback.player.pause())
  const paused = await observe(page)
  await wait(1200)
  const later = await observe(page)
  assert.equal(later.isPlaying, false)
  assert.equal(later.position, paused.position)
  assert.ok(later.peak < 0.001)
  await page.getByRole('button', { name: 'Play' }).click()
  await wait(500)
  const resumed = await observe(page)
  assert.ok(resumed.position > paused.position)
  assert.ok(resumed.peak > 0.01)
})

test('a new tempo scale changes the speed from where it is', async () => {
  const { page } = await openPage()
  await page.getByRole('button', { name: 'Play' }).click()
  await wait(500)
  const atChange = await page.evaluate(() => {
    const { player, observe: look } = window.playback
    player.setTempoScale(0.25)
    return look()
  })
  await wait(1500)
  const later = await observe(page)
  const moved = later.position - atChange.position
  const elapsed = later.contextTime - atChange.contextTime
  assert.ok(Math.abs(moved - elapsed * 0.25) < 0.001)
  assert.ok(later.peak > 0.01)
})

test('playback stops by itself at the end and goes back to the start', async () => {
  const { page } = await openPage()
  await page.evaluate(() => window.playback.player.play(35.2))
  await wait(1000)
  const seen = await observe(page)
  assert.equal(seen.isPlaying, false)
  assert.equal(seen.position, 0)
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

for (const instrument of ['piano', 'recorder', 'guitar'] as const) {
  test(`a ${instrument} note holds and is let go without a click`, async (t) => {
    const { page } = await openPage()
    const sound = await page.evaluate(
      (name) => window.playback.render(name, [60]),
      instrument,
    )
    t.diagnostic(JSON.stringify(sound))
    assert.equal(sound.before, 0)
    assert.ok(sound.peak > 0.05)
    assert.ok(sound.after < 0.0001)
    assert.ok(sound.holdingJump > 0.0005)
    assert.ok(sound.releaseJump < sound.holdingJump * 1.5)
  })

  test(`twenty ${instrument} notes at once do not clip`, async (t) => {
    const { page } = await openPage()
    const sound = await page.evaluate(
      (name) =>
        window.playback.render(
          name,
          [
            40, 43, 45, 48, 50, 52, 55, 57, 60, 62, 64, 67, 69, 72, 74, 76, 79,
            81, 84, 86,
          ],
        ),
      instrument,
    )
    t.diagnostic(JSON.stringify(sound))
    assert.ok(sound.peak < 1)
  })
}
