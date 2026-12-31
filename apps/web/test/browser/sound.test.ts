// Playing a score: the sounds, their recordings, and the speed.

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  importMidi,
  newScore,
  scoreToFile,
  writeEvents,
  type Event,
} from '@gakufu/core'
import type { Locator, Page } from 'playwright'
import { breakableSound, type Breakage } from './breakableSound.ts'
import { savedScore } from './savedScore.ts'
import {
  audioSession,
  firstVoice,
  openApp,
  openFrom,
  openInMore,
  openSample,
  openSounds,
  recordingsReady,
  switchPiano,
  settled,
  soundStateSays,
  stopClockIn,
} from './editorPage.ts'

// Opens the sample score in a browser whose sound `standIn` has changed, and
// presses Play.
async function playWith(standIn: () => void) {
  const { page, errors } = await openApp(standIn)
  await openSample(page, 'Ode to Joy')
  const play = page.getByRole('button', { name: 'Play', exact: true })
  await play.click()
  return { page, errors, play }
}

test('sound the browser keeps off until a touch is told of, and Play can be pressed again', async () => {
  const { page, errors, play } = await playWith(() => {
    AudioContext.prototype.resume = () =>
      Promise.reject(new DOMException('No', 'NotAllowedError'))
  })
  await page.getByText('Click the page, then Play').waitFor()
  await play.waitFor()
  assert.deepEqual(errors, [])
})

// Moves the page's clock on past how long the app waits for sound to
// start: from the output it has, and then from another one.
async function waitedOut(page: Page): Promise<void> {
  await page.clock.runFor(2200)
  await settled(page)
  await page.clock.runFor(2200)
}

test('sound that never starts is told of, but not when it was paused meanwhile', async () => {
  const { page, errors } = await openApp(breakableSound)
  await page.evaluate(() => {
    window.sound.breaksAll = true
    window.sound.breakAs('unanswering')
  })
  // The test moves the page's clock on, past how long the app waits for
  // sound to start.
  await page.clock.install()
  await openSample(page, 'Ode to Joy')
  const play = page.getByRole('button', { name: 'Play', exact: true })
  await play.click()
  const reason = page.getByText('The sound didn’t start. Press Play again.')
  await waitedOut(page)
  await reason.waitFor()
  await play.waitFor()
  await page.keyboard.press('Space')
  await reason.waitFor({ state: 'hidden' })
  await page.keyboard.press('Space')
  await waitedOut(page)
  await settled(page)
  assert.equal(await reason.count(), 0)
  assert.deepEqual(errors, [])
})

test('a browser with no sound output says so', async () => {
  const { page, errors } = await playWith(() => {
    window.AudioContext = class extends AudioContext {
      constructor() {
        super()
        throw new DOMException('No output', 'NotSupportedError')
      }
    }
  })
  await page.getByText('The sound didn’t start. Press Play again.').waitFor()
  assert.deepEqual(errors, [])
})

// Counts the notes the page starts, apart by how each is made.
function notesCounted(): void {
  const started = { recorded: 0, made: 0 }
  window.started = started
  const play = AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start = function startCounted(...when) {
    // The noise in a recorder note made here goes round and is no
    // recording; a recording of a piano is played once.
    if (!this.loop) started.recorded += 1
    play.apply(this, when)
  }
  const sound = OscillatorNode.prototype.start
  OscillatorNode.prototype.start = function startCounted(when) {
    started.made += 1
    sound.call(this, when)
  }
}

// The recordings the page has asked the server for, by their sound.
function recordingsAsked(page: Page): string[] {
  const asked: string[] = []
  page.on('request', (request) => {
    const [, sound] = /\/later\/sounds\/([\w-]+)\//.exec(request.url()) ?? []
    if (sound) asked.push(sound)
  })
  return asked
}

function chosenSound(page: Page): Promise<string | null> {
  // An imported sound is chosen among its soundfont's too, further down.
  return page
    .locator('.sounds button[aria-pressed="true"]')
    .first()
    .getAttribute('aria-label')
}

test('a sound is heard and then chosen in “This score”, its recordings fetched only then, and the part plays from them after a reload', async () => {
  const { page, errors } = await openApp(notesCounted)
  const asked = recordingsAsked(page)
  await openSample(page, 'Ode to Joy')
  const play = page.getByRole('button', { name: 'Play', exact: true })
  await play.click()
  await page.getByRole('button', { name: 'Pause' }).click()
  assert.deepEqual(asked, [])
  assert.ok((await page.evaluate(() => window.started?.made ?? 0)) > 0)

  await openSounds(page)
  assert.equal(await chosenSound(page), 'Piano, Made here')
  const grand = page.getByRole('button', { name: 'Grand piano, Loads 2.0 MB' })
  assert.equal(await grand.getAttribute('aria-pressed'), 'false')
  await page.getByRole('button', { name: 'Hear Grand piano' }).click()
  // The broken chord and the chord, from the recordings.
  await page.waitForFunction(() => window.started?.recorded === 8)
  assert.deepEqual([...new Set(asked)], ['grand-piano'])
  assert.equal(asked.length, 30)
  assert.equal(await chosenSound(page), 'Piano, Made here')

  await grand.click()
  assert.equal(await chosenSound(page), 'Grand piano, Loads 2.0 MB')
  assert.equal(
    (await savedScore(page, 'Ode to Joy')).parts[0]?.sound,
    'grand-piano',
  )
  await page.reload()
  await page.locator('.systems svg').first().waitFor()
  await openSounds(page)
  assert.equal(await chosenSound(page), 'Grand piano, Loads 2.0 MB')
  await page.getByRole('button', { name: 'Close' }).click()
  await play.click()
  await page.waitForFunction(() => (window.started?.recorded ?? 0) > 0)
  assert.equal(await page.locator('.status .notice').count(), 0)
  assert.deepEqual(errors, [])
})

test("a part's sound is chosen from the command list while viewing, and its instrument's own is no choice", async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const choose = async (sound: string) => {
    await page.keyboard.press('Control+k')
    await page
      .getByRole('combobox', { name: 'Search commands' })
      .fill(`played as ${sound}`)
    await page.keyboard.press('Enter')
    return (await savedScore(page, 'Ode to Joy')).parts[0]
  }
  assert.equal((await choose('flute'))?.sound, 'flute')
  await openSounds(page)
  assert.equal(await chosenSound(page), 'Flute, Loads 1.8 MB')
  await page.getByRole('button', { name: 'Close' }).click()
  const own = await choose('piano')
  assert.ok(own)
  assert.equal('sound' in own, false)
  assert.deepEqual(errors, [])
})

test('a sound whose recordings cannot be fetched says so where it was chosen and where it is played, and plays as the sound made here', async () => {
  const { page, errors } = await openApp(notesCounted)
  await page.route('**/later/sounds/**', (route) => route.abort())
  await openSample(page, 'Ode to Joy')
  await openSounds(page)
  const menu = page.getByRole('dialog', { name: 'Options' })
  await page.getByRole('button', { name: 'Hear Flute' }).click()
  await menu
    .getByRole('status')
    .getByText('“Flute” didn’t load. Check the network, then try again.')
    .waitFor()
  assert.deepEqual(await page.evaluate(() => window.started), {
    recorded: 0,
    made: 0,
  })
  await page.getByRole('button', { name: 'Flute, Loads 1.8 MB' }).click()
  await menu
    .getByRole('status')
    .getByText('“Flute” didn’t load. Check the network, then try again.')
    .waitFor()
  assert.equal(await chosenSound(page), 'Flute, Loads 1.8 MB')
  await page.getByRole('button', { name: 'Close' }).click()
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await page
    .locator('.status .notice')
    .getByText('“Flute” didn’t load. The app’s own plays.')
    .waitFor()
  await page.waitForFunction(() => (window.started?.made ?? 0) > 0)
  assert.deepEqual(errors, [])
})

test('a sound chosen from the command list says how much it fetches, is fetched at once, and says so where it cannot be', async () => {
  const { page, errors } = await openApp(notesCounted)
  let isRefused = true
  await page.route('**/later/sounds/**', (route) =>
    isRefused ? route.abort() : route.continue(),
  )
  await openSample(page, 'Ode to Joy')
  const choose = async () => {
    await page.keyboard.press('Control+k')
    await page
      .getByRole('combobox', { name: 'Search commands' })
      .fill('played as grand piano')
    await page
      .getByRole('option', {
        name: 'Sound: grand piano Loads 2.0 MB',
      })
      .click()
  }
  await choose()
  const notice = page.locator('.status .notice')
  await notice
    .getByText('“Grand piano” didn’t load. Check the network')
    .waitFor()
  isRefused = false
  const asked = page.waitForRequest('**/later/sounds/**')
  await choose()
  await asked
  await notice.waitFor({ state: 'hidden' })
  // A note is played from the recordings only once every one of them has
  // come and been decoded, and nothing is said of it.
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await page.waitForFunction(() => (window.started?.recorded ?? 0) > 0)
  assert.equal(await notice.count(), 0)
  assert.deepEqual(errors, [])
})

test('a sound that fails to come after another was chosen says nothing over that one', async () => {
  const { page, errors } = await openApp()
  // The server never answers, so what fails is what the app calls off.
  await page.route('**/later/sounds/**', () => undefined)
  await openSample(page, 'Ode to Joy')
  await openSounds(page)
  const asked = page.waitForRequest('**/later/sounds/**')
  await page.getByRole('button', { name: 'Flute, Loads 1.8 MB' }).click()
  await asked
  const failed = page.waitForEvent('requestfailed')
  await page.getByRole('button', { name: 'Piano, Made here' }).click()
  await failed
  await settled(page)
  assert.equal(await chosenSound(page), 'Piano, Made here')
  assert.equal(await page.locator('.status .notice').count(), 0)
  assert.deepEqual(errors, [])
})

const TONES = fileURLToPath(
  new URL(
    '../../../../packages/soundfont/test/fixtures/tones.sf2',
    import.meta.url,
  ),
)

// Opens “This score” and chooses a soundfont's file there, as a press on
// “Import a sound” does.
async function importFile(
  page: Page,
  file: string | { name: string; mimeType: string; buffer: Buffer },
): Promise<void> {
  await openSounds(page)
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Import a sound', exact: true }).click(),
  ])
  await chooser.setFiles(file)
}

test('a sound of a soundfont is found, heard, and then chosen, and the score has its name alone', async () => {
  const { page, errors } = await openApp(notesCounted)
  await openSample(page, 'Ode to Joy')
  await importFile(page, TONES)
  const font = page.getByRole('region', { name: 'Test tones' })
  await font.getByText('Choosing a sound keeps 0.0 MB here.').waitFor()
  assert.equal(await font.getByRole('button', { name: /^Hear / }).count(), 14)
  await font.getByRole('searchbox', { name: 'Find a sound' }).fill('PLUCK')
  await font.getByRole('button', { name: 'Hear Pluck' }).click()
  // The broken chord and the chord.
  await page.waitForFunction(() => window.started?.recorded === 8)
  assert.equal(await page.evaluate(() => window.started?.made), 0)
  assert.equal(await chosenSound(page), 'Piano, Made here')

  await font.getByRole('button', { name: 'Pluck', exact: true }).click()
  await font.getByRole('button', { name: 'Remove' }).waitFor()
  assert.equal(await chosenSound(page), 'Pluck, Test tones')
  const [part] = (await savedScore(page, 'Ode to Joy')).parts
  const { font: id, ...named } = part?.importedSound ?? {}
  assert.match(id ?? '', /^[0-9a-z]+-[0-9a-z]+$/)
  assert.deepEqual(named, {
    fontName: 'Test tones',
    bank: 0,
    program: 24,
    name: 'Pluck',
  })
  assert.deepEqual(errors, [])
})

test("a soundfont that is removed leaves its name on the part, which plays in the app's own sound and says so, until the file is imported again", async () => {
  const { page, errors } = await openApp(notesCounted)
  await openSample(page, 'Ode to Joy')
  await importFile(page, TONES)
  const font = page.getByRole('region', { name: 'Test tones' })
  await font.getByRole('button', { name: 'Pluck', exact: true }).click()
  await font.getByRole('button', { name: 'Remove', exact: true }).click()
  await page
    .getByRole('button', { name: 'Pluck, Not in this browser' })
    .waitFor()
  const listed = page.getByRole('button', { name: 'Test tones, 0.0 MB' })
  assert.equal(await listed.count(), 0)
  await page.getByRole('button', { name: 'Hear Pluck' }).click()
  await page
    .getByRole('dialog', { name: 'Options' })
    .getByRole('status')
    .getByText('An imported sound isn’t here. The app’s own plays.')
    .waitFor()
  // The app's own piano is made and not recorded.
  await page.waitForFunction(() => (window.started?.made ?? 0) > 0)
  assert.equal(await page.evaluate(() => window.started?.recorded), 0)
  await page.getByRole('button', { name: 'Close' }).click()
  const play = page.getByRole('button', { name: 'Play', exact: true })
  await play.click()
  const notice = page.locator('.status .notice')
  await notice
    .getByText('An imported sound isn’t here. The app’s own plays.')
    .waitFor()
  assert.equal(await page.evaluate(() => window.started?.recorded), 0)
  assert.ok((await page.evaluate(() => window.started?.made ?? 0)) > 0)
  await page.getByRole('button', { name: 'Pause' }).click()

  await importFile(page, TONES)
  await font.getByRole('button', { name: 'Pluck', exact: true }).click()
  await page.getByRole('button', { name: 'Pluck, Test tones' }).waitFor()
  await page.getByRole('button', { name: 'Close' }).click()
  await play.click()
  await page.waitForFunction(() => (window.started?.recorded ?? 0) > 0)
  assert.equal(await notice.count(), 0)
  assert.deepEqual(errors, [])
})

declare global {
  interface Window {
    idle: { isWaitedFor: () => boolean; comes: () => void }
  }
}

test('a soundfont that is removed while it is read ahead of Play goes at once and is not heard', async () => {
  const { page, errors } = await openApp(() => {
    // The page is idle only when the test says so.
    const waiting: IdleRequestCallback[] = []
    const idle = { didTimeout: false, timeRemaining: () => 1 }
    const comes = () => {
      for (const callback of waiting.splice(0)) callback(idle)
    }
    window.requestIdleCallback = (callback) => {
      waiting.push(callback)
      return 0
    }
    window.idle = { isWaitedFor: () => waiting.length > 0, comes }
  })
  await page.evaluate(notesCounted)
  await openSample(page, 'Ode to Joy')
  await importFile(page, TONES)
  const font = page.getByRole('region', { name: 'Test tones' })
  await page.evaluate(() => window.idle.comes())
  await font.getByRole('button', { name: 'Pluck', exact: true }).click()
  // Once for the notes of the score, and then for the first recording.
  await page.waitForFunction(() => window.idle.isWaitedFor())
  await page.evaluate(() => window.idle.comes())
  await page.waitForFunction(() => window.idle.isWaitedFor())
  await font.getByRole('button', { name: 'Remove', exact: true }).click()
  await page
    .getByRole('button', { name: 'Pluck, Not in this browser' })
    .waitFor()
  await page.getByRole('button', { name: 'Hear Pluck' }).click()
  await page.waitForFunction(() => {
    const { recorded = 0, made = 0 } = window.started ?? {}
    return recorded + made > 0
  })
  assert.equal(await page.evaluate(() => window.started?.recorded), 0)
  assert.deepEqual(errors, [])
})

test('a file that is no soundfont, a damaged one, and one there is no room for are refused in words, and nothing is kept', async () => {
  const { page, errors } = await openApp(() => {
    navigator.storage.estimate = () =>
      Promise.resolve({ quota: 5_010_000, usage: 5_000_000 })
  })
  await openSample(page, 'Ode to Joy')
  const said = page.getByRole('dialog', { name: 'Options' })
  const whole = await readFile(TONES)
  for (const [name, buffer, words] of [
    [
      'song.sf2',
      Buffer.from('Words and no sound'),
      'This is no soundfont. Choose an .sf2 or .sf3 file.',
    ],
    [
      'half.sf2',
      whole.subarray(0, 9000),
      'The soundfont is damaged. Download it again.',
    ],
  ] as const) {
    await importFile(page, { name, mimeType: '', buffer })
    await said.getByRole('status').getByText(words).waitFor()
    await page.getByRole('button', { name: 'Close' }).click()
  }
  await importFile(page, TONES)
  await page.getByRole('button', { name: 'Reed', exact: true }).click()
  await said
    .getByRole('status')
    .getByText('No room for 0.0 MB: this browser has 0.0 MB left.')
    .waitFor()
  assert.equal(await chosenSound(page), 'Piano, Made here')
  const remove = page.getByRole('button', { name: 'Remove', exact: true })
  assert.equal(await remove.count(), 0)
  assert.deepEqual(errors, [])
})

test('“Import a sound” in the command list opens Options and asks for the file', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  // The browser hands choosers to the test only from a moment after it is
  // asked to.
  const chooser = page.waitForEvent('filechooser')
  await page.keyboard.press('Control+k')
  await page
    .getByRole('combobox', { name: 'Search commands' })
    .fill('soundfont')
  await page.keyboard.press('Enter')
  await (await chooser).setFiles(TONES)
  await page.getByRole('region', { name: 'Test tones' }).waitFor()
  assert.deepEqual(errors, [])
})

test('a browser with an audio session is told the sound is for listening to once it is asked for, and not before', async () => {
  const { page, errors, play } = await playWith(audioSession)
  await play.waitFor({ state: 'hidden' })
  assert.equal(
    await page.evaluate(() => navigator.audioSession?.type),
    'playback',
  )

  const untouched = await openApp(audioSession)
  await openSample(untouched.page, 'Ode to Joy')
  assert.equal(
    await untouched.page.evaluate(() => navigator.audioSession?.type),
    'auto',
  )
  assert.deepEqual([...errors, ...untouched.errors], [])
})

// Waits until the line that follows the sound moves, which is only there
// while the score plays.
async function lineMoves(page: Page): Promise<void> {
  await page.locator('.playhead').waitFor()
  const from = await lineAt(page)
  await page.waitForFunction((before) => {
    const line = document.querySelector('.playhead:not([hidden])')
    return line !== null && line.getBoundingClientRect().left !== before
  }, from)
}

function lineAt(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      document.querySelector('.playhead')?.getBoundingClientRect().left ?? 0,
  )
}

const BREAKAGES: [Breakage, string][] = [
  ['unanswering', 'that never answers when it is asked to run'],
  ['still', 'that says it runs while its clock stands still'],
  ['interrupted', 'that another app took and never gave back'],
  ['closed', 'that the browser closed'],
]

for (const [breakage, told] of BREAKAGES) {
  test(`Play goes on where it was paused after an output ${told}`, async (t) => {
    const { page, errors } = await openApp(breakableSound)
    await page.clock.install()
    await openSample(page, 'Ode to Joy')
    const play = page.getByRole('button', { name: 'Play', exact: true })
    await play.click()
    await lineMoves(page)
    // Past the time in which an output may still be waking.
    await page.clock.fastForward(3000)
    await page.getByRole('button', { name: 'Pause' }).click()
    await page.evaluate((as) => window.sound.breakAs(as), breakage)
    const pressed = performance.now()
    await play.click()
    await lineMoves(page)
    t.diagnostic(`${Math.round(performance.now() - pressed)} ms`)
    assert.deepEqual(
      await page.evaluate(() => [window.sound.opened, window.sound.open]),
      [2, 1],
    )
    assert.equal(await page.locator('.status .notice').count(), 0)
    assert.deepEqual(errors, [])
  })
}

// Outputs that stand still only because the device behind them is waking,
// with what brings the page to where Play finds one.
const WAKING: [string, (page: Page, play: Locator) => Promise<void>][] = [
  [
    'has never run and is slow to start',
    (page) => page.evaluate(() => window.sound.breakAs('unanswering')),
  ],
  [
    'stands still again just after it started',
    async (page, play) => {
      await play.click()
      await lineMoves(page)
      await page.getByRole('button', { name: 'Pause' }).click()
      await page.evaluate(() => window.sound.breakAs('still'))
    },
  ],
]

for (const [how, bringTo] of WAKING) {
  test(`Play waits for an output that ${how}, and opens no other`, async () => {
    const { page, errors } = await openApp(breakableSound)
    await page.clock.install()
    await openSample(page, 'Ode to Joy')
    const play = page.getByRole('button', { name: 'Play', exact: true })
    await bringTo(page, play)
    await stopClockIn(page, 500)
    const asked = await page.evaluate(() => window.sound.asked)
    await play.click()
    await page.waitForFunction((n) => window.sound.asked > n, asked)
    await page.clock.runFor(1500)
    await page.evaluate(() => window.sound.giveBack())
    await page.clock.resume()
    await lineMoves(page)
    assert.deepEqual(
      await page.evaluate(() => [window.sound.opened, window.sound.open]),
      [1, 1],
    )
    assert.equal(await page.locator('.status .notice').count(), 0)
    assert.deepEqual(errors, [])
  })
}

test('a score whose sound is taken while it plays is paused and says so, and Play goes on from there, given back or not', async () => {
  const { page, errors, play } = await playWith(breakableSound)
  const stopped = page.getByText('The sound stopped. Press Play to go on.')
  await page.waitForFunction(() => window.sound.opened === 1)
  await lineMoves(page)
  const from = await lineAt(page)
  await page.evaluate(() => window.sound.breakAs('interrupted'))
  await stopped.waitFor()
  await play.click()
  await lineMoves(page)
  assert.ok((await lineAt(page)) > from)
  await page.evaluate(() => window.sound.breakAs('interrupted'))
  await stopped.waitFor()
  await page.evaluate(() => window.sound.giveBack())
  await play.click()
  await lineMoves(page)
  assert.equal(await page.evaluate(() => window.sound.open), 1)
  assert.equal(await stopped.count(), 0)
  assert.deepEqual(errors, [])
})

test('Play that can’t work says why within moments, and Help opens at the state of the sound, which can be copied', async () => {
  const { page, errors, play } = await playWith(() => undefined)
  await page.addInitScript(breakableSound)
  await page.reload()
  await page.locator('.systems svg').first().waitFor()
  await play.click()
  await lineMoves(page)
  await page.getByRole('button', { name: 'Pause' }).click()
  await page.evaluate(() => {
    window.sound.breaksAll = true
    window.sound.breakAs('interrupted')
  })
  await play.click()
  await page
    .getByText('Another app may have the sound. End it, then Play.')
    .waitFor()
  await play.waitFor()

  await page.evaluate(() => {
    navigator.clipboard.writeText = (text) => {
      document.body.dataset.copied = text
      return Promise.resolve()
    }
  })
  await openFrom(page, 'Help')
  await page.getByRole('button', { name: 'Copy the sound’s state' }).click()
  await page.getByText('The state is copied.').waitFor()
  const copied = await page.evaluate(() => document.body.dataset.copied ?? '')
  assert.match(copied, /^Gakufu dev, .+, in a browser\noutput 2: interrupted, /)
  assert.match(copied, /\nclock: 0\.\d\d s, moved 0\.00 s in 0\.3 s\n/)
  assert.match(copied, /\nsession: /)
  assert.match(copied, /\n\d\d:\d\d:\d\d output 1 given up: interrupted\n/)
  assert.doesNotMatch(copied, /Ode to Joy/)

  // Once the other app is done, the next press plays.
  await page.keyboard.press('Escape')
  await page.evaluate(() => {
    window.sound.breaksAll = false
  })
  await play.click()
  await lineMoves(page)
  assert.deepEqual(errors, [])
})

// A sound whose recordings are held up at one of two places, and what lets
// the next asking through.
const HELD_UP: [string, (page: Page) => Promise<() => Promise<void>>][] = [
  [
    'are never sent',
    async (page) => {
      await page.route('**/later/sounds/**', () => undefined)
      return () => page.unrouteAll()
    },
  ],
  [
    'are never decoded',
    async (page) => {
      await page.evaluate(() => {
        const decode = BaseAudioContext.prototype.decodeAudioData
        BaseAudioContext.prototype.decodeAudioData = () =>
          new Promise(() => undefined)
        window.addEventListener('decodes', () => {
          BaseAudioContext.prototype.decodeAudioData = decode
        })
      })
      return () =>
        page.evaluate(() => {
          window.dispatchEvent(new Event('decodes'))
        })
    },
  ],
]

for (const [how, holdUp] of HELD_UP) {
  test(`a score whose recordings ${how} waits five seconds for them and then plays in the sound made here, and the next Play after they are given up asks afresh`, async () => {
    const { page, errors } = await openApp(notesCounted)
    await page.clock.install()
    await openSample(page, 'Ode to Joy')
    const letThrough = await holdUp(page)
    await openSounds(page)
    await page.getByRole('button', { name: 'Flute, Loads 1.8 MB' }).click()
    await page.getByRole('button', { name: 'Close' }).click()
    await page.getByRole('button', { name: 'Play', exact: true }).click()
    await page.getByRole('button', { name: 'Loading' }).waitFor()
    assert.equal(await page.evaluate(() => window.started?.made), 0)
    await page.clock.fastForward(5000)
    await page
      .getByText('“Flute” isn’t ready yet. The app’s own plays.')
      .waitFor()
    await lineMoves(page)
    assert.ok((await page.evaluate(() => window.started?.made ?? 0)) > 0)
    await page.getByRole('button', { name: 'Pause' }).click()

    await page.clock.fastForward(41_000)
    await page.getByText('“Flute” didn’t load.').waitFor()
    await letThrough()
    // The recordings that go round are not counted, so what is waited for
    // is that they are ready.
    await page.getByRole('button', { name: 'Play', exact: true }).click()
    await lineMoves(page)
    await recordingsReady(page, 'flute')
    assert.deepEqual(errors, [])
  })
}

// Holds the recordings back from the page until they are let through, but for
// the first few.
async function holdBack(page: Page, butFor = 0): Promise<() => void> {
  const { promise: isLetThrough, resolve: letThrough } =
    Promise.withResolvers<void>()
  let asked = 0
  await page.route('**/later/sounds/**', async (route) => {
    asked += 1
    if (asked > butFor) await isLetThrough
    await route.continue()
  })
  return letThrough
}

// Opens the piano sample and chooses the grand piano for it.
async function openInGrandPiano(page: Page): Promise<void> {
  await openSample(page, 'Ode to Joy')
  await openSounds(page)
  await page.getByRole('button', { name: 'Grand piano, Loads 2.0 MB' }).click()
  await page.getByRole('button', { name: 'Close' }).click()
}

const startedNow = (page: Page) =>
  page.evaluate(() => ({ recorded: 0, made: 0, ...window.started }))

test('Play says how much of a sound has come, starts in it once it is here, and plays no note in another', async () => {
  const { page, errors } = await openApp(notesCounted)
  const letThrough = await holdBack(page, 3)
  await openInGrandPiano(page)
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await page.getByRole('button', { name: 'Loading' }).waitFor()
  await page
    .locator('.status .notice')
    .getByText(/^“Grand piano” is loading\. 0\.[1-9] of 2\.0 MB\.$/)
    .waitFor()
  assert.deepEqual(await startedNow(page), { recorded: 0, made: 0 })
  letThrough()
  await page.getByRole('button', { name: 'Pause' }).waitFor()
  await lineMoves(page)
  await page.locator('.status .notice').waitFor({ state: 'detached' })
  const { recorded, made } = await startedNow(page)
  assert.ok(recorded > 0)
  assert.equal(made, 0)
  assert.deepEqual(errors, [])
})

test('a sound that comes while the score plays in the one made here is heard from the next Play', async () => {
  const { page, errors } = await openApp(notesCounted)
  await page.clock.install()
  const letThrough = await holdBack(page)
  await openInGrandPiano(page)
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await page.getByRole('button', { name: 'Loading' }).waitFor()
  await page.clock.fastForward(5000)
  await lineMoves(page)
  const before = await startedNow(page)
  letThrough()
  await recordingsReady(page, 'grand-piano')
  // Notes are given to the clock ahead, so some are given after that.
  await page.waitForFunction(
    (made) => (window.started?.made ?? 0) > made + 4,
    before.made,
  )
  assert.equal((await startedNow(page)).recorded, 0)
  await page.getByRole('button', { name: 'Pause' }).click()
  const { made } = await startedNow(page)
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await page.waitForFunction(() => (window.started?.recorded ?? 0) > 0)
  assert.equal((await startedNow(page)).made, made)
  assert.deepEqual(errors, [])
})

test('the press that waits for a sound is what turns the sound on, as an iPhone asks', async () => {
  const { page, errors } = await openApp(() => {
    // An output starts only while a press is being answered, and not later.
    let isPressed = false
    window.addEventListener(
      'click',
      () => {
        isPressed = true
        setTimeout(() => {
          isPressed = false
        })
      },
      true,
    )
    const resume = AudioContext.prototype.resume
    AudioContext.prototype.resume = function resumeIfPressed() {
      return isPressed || this.state === 'running'
        ? resume.call(this)
        : Promise.reject(new DOMException('No press', 'NotAllowedError'))
    }
  })
  const letThrough = await holdBack(page)
  await openInGrandPiano(page)
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await page.getByRole('button', { name: 'Loading' }).waitFor()
  await settled(page)
  letThrough()
  await lineMoves(page)
  assert.deepEqual(errors, [])
})

test('a press on Play while it waits for a sound calls it off', async () => {
  const { page, errors } = await openApp(notesCounted)
  const letThrough = await holdBack(page)
  await openInGrandPiano(page)
  const play = page.getByRole('button', { name: 'Play', exact: true })
  const loading = page.getByRole('button', { name: 'Loading' })
  await play.click()
  await loading.click()
  await play.waitFor()
  await page.keyboard.press('Space')
  await loading.waitFor()
  await page.keyboard.press('Escape')
  await play.waitFor()
  assert.equal(await page.locator('.status .notice').count(), 0)
  letThrough()
  await recordingsReady(page, 'grand-piano')
  assert.deepEqual(await startedNow(page), { recorded: 0, made: 0 })
  assert.deepEqual(errors, [])
})

test('a key of the piano waits for its sound, and only the last one pressed meanwhile is heard, in it alone', async () => {
  const { page, errors } = await openApp(notesCounted)
  const letThrough = await holdBack(page)
  await openInGrandPiano(page)
  await switchPiano(page)
  for (const key of ['C4', 'E4', 'G4']) {
    await page.getByRole('button', { name: key, exact: true }).click()
  }
  await page.getByText('“Grand piano” is loading.').waitFor()
  letThrough()
  await page.waitForFunction(() => (window.started?.recorded ?? 0) > 0)
  assert.deepEqual(await startedNow(page), { recorded: 1, made: 0 })
  assert.deepEqual(errors, [])
})

test('the sound of a score that was closed is there for the next one that has it, with nothing fetched', async () => {
  const { page, errors } = await openApp(notesCounted)
  await openInGrandPiano(page)
  await recordingsReady(page, 'grand-piano')
  await page.getByRole('link', { name: 'Back to the library' }).click()
  const asked = recordingsAsked(page)
  await openSample(page, 'Ode to Joy')
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await page.waitForFunction(() => (window.started?.recorded ?? 0) > 0)
  assert.equal((await startedNow(page)).made, 0)
  assert.deepEqual(asked, [])
  assert.deepEqual(errors, [])
})

test('“Sound” says which instrument it is chosen for, and that it holds for the whole score', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await openSounds(page)
  const panel = page.locator('.sounds')
  assert.match(
    (await panel.locator('summary').textContent()) ?? '',
    /^Sound of the piano/,
  )
  await panel.getByText('For the whole score').waitFor()
  assert.deepEqual(errors, [])
})

test('an imported sound plays on through another output when the first is dead, and is let go of once no part has it', async () => {
  const { page, errors } = await openApp(breakableSound)
  await page.evaluate(notesCounted)
  await openSample(page, 'Ode to Joy')
  await importFile(page, TONES)
  const font = page.getByRole('region', { name: 'Test tones' })
  await font.getByRole('button', { name: 'Pluck', exact: true }).click()
  await font.getByRole('button', { name: 'Remove' }).waitFor()
  await page.getByRole('button', { name: 'Close' }).click()
  const play = page.getByRole('button', { name: 'Play', exact: true })
  await play.click()
  await page.waitForFunction(() => (window.started?.recorded ?? 0) > 0)
  await page.getByRole('button', { name: 'Pause' }).click()
  const before = await page.evaluate(() => ({ ...window.started }))
  await page.evaluate(() => window.sound.breakAs('closed'))
  await play.click()
  await lineMoves(page)
  const after = await page.evaluate(() => ({ ...window.started }))
  assert.equal(await page.evaluate(() => window.sound.opened), 2)
  assert.ok((after.recorded ?? 0) > (before.recorded ?? 0))
  assert.equal(after.made, before.made)
  await soundStateSays(page, 'imported sounds: 1')

  await page.getByRole('button', { name: 'Pause' }).click()
  await openSounds(page)
  await page.getByRole('button', { name: 'Piano, Made here' }).click()
  await page.getByRole('button', { name: 'Close' }).click()
  await play.click()
  await lineMoves(page)
  await soundStateSays(page, 'imported sounds: 0')
  assert.deepEqual(errors, [])
})

test('a sound changed ten times in a row while the score plays leaves Play working, and only the last one’s recordings held', async () => {
  const { page, errors, play } = await playWith(breakableSound)
  await lineMoves(page)
  await openSounds(page)
  const sounds = ['Flute', 'Grand piano', 'Baroque recorder', 'Nylon-string']
  for (let change = 0; change < 10; change += 1) {
    await page
      .locator('.sounds')
      .getByRole('button', {
        name: new RegExp(`^${sounds[change % sounds.length]}.*, Loads`),
      })
      .click()
  }
  await page.getByRole('button', { name: 'Close' }).click()
  await lineMoves(page)
  await page.getByRole('button', { name: 'Pause' }).click()
  await play.click()
  await lineMoves(page)
  await recordingsReady(page, 'grand-piano')
  assert.equal(await page.evaluate(() => window.sound.open), 1)
  assert.deepEqual(errors, [])
})

test('“This score” has the speed the score plays at and the tempo it opens at', async () => {
  const { page, errors } = await openApp()
  await page.setViewportSize({ width: 1440, height: 900 })
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  await openFrom(page, 'Options')
  const panel = page.getByRole('tabpanel', { name: 'This score' })
  const speed = panel.getByRole('slider', { name: 'Speed' })
  assert.equal(await speed.inputValue(), '1')
  await speed.fill('0.6')
  await panel.getByText('Speed 60%').waitFor()
  assert.equal(await speed.getAttribute('aria-valuetext'), '60%')
  // The tempo is the first measure's, whatever is selected.
  await page.keyboard.press('Escape')
  await page.keyboard.press('$')
  await openFrom(page, 'Options')
  assert.equal(await speed.inputValue(), '0.6')
  await panel.getByRole('textbox', { name: 'Tempo' }).fill('72')
  await page.keyboard.press('Enter')
  const { measures } = await savedScore(page, 'Ode to Joy')
  assert.equal(measures[0]?.tempo, 72)
  assert.equal(measures.at(-1)?.tempo, undefined)
  assert.deepEqual(errors, [])
})

test('the Transpose button moves the whole piece and its key', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  await openInMore(page, 'Transpose')
  await page.getByRole('button', { name: 'Up a tone' }).click()
  const score = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(score.measures[0]?.key, { fifths: 2, mode: 'major' })
  assert.deepEqual(firstVoice(score, 0)?.[0]?.notes, [
    { step: 'F', alter: 1, octave: 4 },
  ])
  // Undo works with the popover still open.
  await page.keyboard.press('Control+z')
  const undone = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(undone.measures[0]?.key, { fifths: 0, mode: 'major' })
  assert.deepEqual(errors, [])
})

test("Export PDF in a score's menu prints the score with every line drawn", async () => {
  const { page, errors } = await openApp()
  // The print window can't be driven, so the test stands in for it: it
  // tells the page it is about to print, as a browser does, and counts
  // the lines of music on it.
  await page.evaluate(() => {
    window.print = () => {
      window.dispatchEvent(new Event('beforeprint'))
      const lines = document.querySelectorAll('.printed svg').length
      document.body.dataset.printed = `${lines} lines`
    }
  })
  await page.setViewportSize({ width: 1280, height: 400 })
  await page.getByRole('button', { name: 'More for Ode to Joy' }).click()
  await page.getByRole('menuitem', { name: 'Export PDF' }).click()
  await page.locator('body[data-printed="4 lines"]').waitFor()
  assert.deepEqual(errors, [])
})

test('a slash plays the chord named over it, the next one with no name the same, and the MIDI file has them', async () => {
  const slash: Event = {
    duration: { base: 'half', dots: 0 },
    notes: [],
    slash: 'rhythm',
  }
  const empty = newScore({
    id: 'slashes',
    title: 'Slashes',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 1,
  })
  const { score } = writeEvents(
    empty,
    { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 },
    [{ ...slash, chordSymbol: 'C' }, slash],
  )
  const { page, errors } = await openApp(() => {
    const play = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function startNoted(when) {
      // Each note is a triangle, with a sine over it.
      if (this.type === 'triangle') {
        const heard = document.body.dataset.heard ?? ''
        document.body.dataset.heard = `${heard} ${this.frequency.value.toFixed()}`
      }
      play.call(this, when)
    }
  })
  await page.locator('input[type=file]').setInputFiles({
    name: 'slashes.gakufu',
    mimeType: 'application/json',
    buffer: Buffer.from(scoreToFile(score)),
  })
  await page.locator('.systems svg').first().waitFor()
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  // C4, E4, and G4, in hertz, twice.
  await page
    .locator('body[data-heard=" 262 330 392 262 330 392"]')
    .waitFor({ state: 'attached' })

  await page.keyboard.press('Control+k')
  await page.keyboard.type('Export MIDI')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.keyboard.press('Enter'),
  ])
  const { score: read } = importMidi(await readFile(await download.path()), 'x')
  assert.deepEqual(
    firstVoice(read, 0)?.map(({ notes }) =>
      notes.map(({ step, octave }) => `${step}${octave}`),
    ),
    [
      ['C4', 'E4', 'G4'],
      ['C4', 'E4', 'G4'],
    ],
  )
  assert.deepEqual(errors, [])
})
