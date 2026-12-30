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

for (const sound of ['guitar', 'nylon-guitar', 'steel-guitar'] as const) {
  test(`a ${sound} note a finger goes on from sounds at the pitch it goes to, and is not struck again`, async (t) => {
    const { page } = await openPage()
    const [before, after] = await page.evaluate(
      (name) => window.playback.renderBent(name, 60, 2),
      sound,
    )
    t.diagnostic(JSON.stringify([before, after]))
    assert.ok(before && after)
    assert.deepEqual([before.pitch, after.pitch], [60, 62])
    assert.ok(after.loudness < before.loudness)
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

for (const file of ['tones.sf2', 'tones.sf3'] as const) {
  test(`a note of an ${file.slice(-4)} sounds at its own pitch for as long as it is held, as loud as the app's own, with no click where it comes round`, async (t) => {
    const { page, errors } = await openPage()
    // The recording is of the A three keys below, and lasts a fifteenth of a
    // second.
    const heard = await page.evaluate(
      (name) => window.playback.renderImported(name, 0, { midi: 60 }, 6),
      file,
    )
    const own = await page.evaluate(() =>
      window.playback.renderHeld('recorder', 60, 6),
    )
    t.diagnostic(JSON.stringify({ heard, own }))
    assert.equal(heard.pitch, 60)
    assert.ok(heard.last > heard.soon * 0.97)
    assert.ok(heard.last < heard.soon * 1.03)
    assert.ok(heard.laterJump < heard.firstJump * 1.05)
    assert.ok(heard.soon > own.soon * 0.7)
    assert.ok(heard.soon < own.soon * 1.4)
    assert.deepEqual(errors, [])
  })
}

test('a recording of a soundfont that goes round nothing is played once', async (t) => {
  const { page } = await openPage()
  const { levels } = await page.evaluate(() =>
    window.playback.renderImported('tones.sf2', 24, { midi: 57 }, 1),
  )
  t.diagnostic(JSON.stringify(levels))
  assert.ok((levels[0] ?? 0) > 0.05)
  assert.ok(levels.slice(2).every((level) => level === 0))
})

test('a key struck harder plays the recording that is for it', async () => {
  const { page } = await openPage()
  const [soft, hard] = await page.evaluate(async () => [
    await window.playback.renderImported(
      'tones.sf2',
      0,
      { midi: 69, velocity: 100 },
      2,
    ),
    await window.playback.renderImported(
      'tones.sf2',
      0,
      { midi: 69, velocity: 101 },
      2,
    ),
  ])
  assert.ok(soft && hard)
  // It was made twice as loud.
  assert.ok(Math.abs(hard.soon / soft.soon - 2) < 0.02)
})

test("a note outside a soundfont's keys is played at its own pitch by the recording of the nearest", async (t) => {
  const { page } = await openPage()
  const { inside, above, below } = await page.evaluate(async () => {
    const zone: [number, number][] = [
      // Keys 60 to 72, of a recording of the A above middle C.
      [43, 60 | (72 << 8)],
      [54, 1],
      [58, 69],
    ]
    const data = Int16Array.from({ length: 1000 }, (_, frame) =>
      Math.round(8000 * Math.sin((2 * Math.PI * frame) / 50)),
    )
    const sample = { data, rate: 22000, loop: { from: 100, to: 900 } }
    const heard = (midi: number) =>
      window.playback.renderImported({ zone, sample }, 0, { midi }, 1)
    return {
      inside: await heard(72),
      above: await heard(79),
      below: await heard(48),
    }
  })
  t.diagnostic(JSON.stringify({ inside, above, below }))
  assert.deepEqual([above.pitch, below.pitch], [79, 48])
  assert.ok(above.soon > inside.soon * 0.7)
  assert.ok(below.soon > inside.soon * 0.7)
})

test('a soundfont whose numbers are far out of range is played, and nothing fails', async () => {
  const { page, errors } = await openPage()
  const levels = await page.evaluate(async () => {
    const data = new Int16Array(1000).fill(8000)
    const sample = { data, loop: { from: 0, to: 1000 } }
    const heard = (...zone: [number, number][]) =>
      window.playback.renderImported(
        { zone: [...zone, [54, 1]], sample },
        0,
        { midi: 127 },
        1,
      )
    return [
      // As soft as can be, and falling.
      await heard([48, 32767], [37, 500]),
      // Raised by more octaves than there are.
      await heard([51, 32767], [56, 32767], [58, 0]),
    ].map(({ soon }) => soon)
  })
  assert.ok((levels[0] ?? 0) > 0)
  assert.deepEqual(errors, [])
})

test("a soundfont's note rises, falls, and dies away in the time its file says", async (t) => {
  const { page } = await openPage()
  const { levels } = await page.evaluate(() =>
    window.playback.renderImported(
      {
        // Half a second to rise, a fall by 20 decibels that takes a fifth of
        // five seconds, and once it is let go one by 100 in a second.
        zone: [
          [34, -1200],
          [36, 2786],
          [37, 200],
          [38, 0],
          [54, 1],
        ],
        sample: {
          data: Int16Array.from({ length: 1000 }, (_, frame) =>
            Math.round(8000 * Math.sin((2 * Math.PI * frame) / 100)),
          ),
          loop: { from: 100, to: 900 },
        },
      },
      0,
      { midi: 60 },
      3,
    ),
  )
  t.diagnostic(JSON.stringify(levels))
  const at = (seconds: number) => levels[Math.round(seconds * 10)] ?? 0
  // Where it is held it has fallen by 20 decibels, to a tenth.
  const full = at(2) * 10
  assert.ok(at(0.2) > full * 0.45 && at(0.2) < full * 0.55)
  // Halfway through its fall it has fallen by 10.
  assert.ok(at(1) > full * 0.25 && at(1) < full * 0.32)
  assert.ok(at(2.8) > full * 0.095 && at(2.8) < full * 0.105)
  // A quarter of a second after it is let go it is 25 below that.
  assert.ok(at(3.2) > at(2) * 0.04 && at(3.2) < at(2) * 0.08)
})

test('only what the notes to be played need is read of a soundfont, and let go of with it', async () => {
  const { page } = await openPage()
  assert.deepEqual(
    await page.evaluate(() => window.playback.readyAfter(50, 69)),
    { brought: [true, false], forgotten: [false, false] },
  )
})

test('a sound too large for a phone, one the browser cannot decode, and one of too many recordings at once are refused in words', async () => {
  const { page } = await openPage()
  const refusals = await page.evaluate(async () => {
    // What a compressed recording starts with, in one page of one packet, and
    // nothing after it.
    const data = new Uint8Array(100)
    data.set(new TextEncoder().encode('OggS'))
    data[5] = 2
    data.set([1, 72], 26)
    data.set(new TextEncoder().encode('vorbis'), 29)
    new DataView(data.buffer).setUint32(40, 44100, true)
    const loop = { from: 0, to: 50_000_001 }
    return [
      await window.playback.refusalOf({
        zone: [[54, 1]],
        sample: { data, loop },
      }),
      await window.playback.refusalOf({ zone: [], sample: { data } }),
      await window.playback.refusalOf({
        zone: [],
        sample: { data: new Int16Array(100) },
        times: 33,
      }),
    ]
  })
  assert.deepEqual(refusals, [
    'This sound needs over 200 MB here. Choose a smaller one.',
    'This browser can’t decode that .sf3. Try its .sf2.',
    'This sound plays too much at once. Choose another.',
  ])
})

test("a score whose soundfont is missing plays in its instrument's own sound", async () => {
  const { page, errors } = await openPage()
  await page.evaluate(() => window.playback.loadUnbrought())
  await play(page)
  await page.waitForFunction(() => window.playback.observe().position >= 1)
  const seen = await observe(page)
  assert.ok(seen.oscillatorsStarted > 0)
  assert.ok(seen.peak > 0.01)
  assert.deepEqual(errors, [])
})
