// Playing a score: the sounds, their recordings, and the speed.

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import type { Page } from 'playwright'
import { savedScore } from './savedScore.ts'
import {
  audioSession,
  firstVoice,
  openApp,
  openFrom,
  openSample,
  settled,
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

test('sound that never starts is told of, but not when it was paused meanwhile', async () => {
  const { page, errors } = await openApp(() => {
    AudioContext.prototype.resume = () => new Promise(() => undefined)
  })
  // The test moves the page's clock on, past how long the app waits for
  // sound to start.
  await page.clock.install()
  await openSample(page, 'Ode to Joy')
  const play = page.getByRole('button', { name: 'Play', exact: true })
  await play.click()
  const reason = page.getByText('the browser couldn’t start it')
  await page.clock.fastForward(3200)
  await reason.waitFor()
  await play.waitFor()
  await page.keyboard.press('Space')
  await reason.waitFor({ state: 'hidden' })
  await page.keyboard.press('Space')
  await page.clock.fastForward(3200)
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
  await page.getByText('the browser couldn’t start it').waitFor()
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

  await page.getByRole('button', { name: 'This score' }).click()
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
  await page.getByRole('button', { name: 'This score' }).click()
  assert.equal(await chosenSound(page), 'Grand piano, Loads 2.0 MB')
  await page.getByRole('button', { name: 'Close' }).click()
  await play.click()
  await page.waitForFunction(() => (window.started?.recorded ?? 0) > 0)
  assert.equal(await page.evaluate(() => window.started?.made), 0)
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
  await page.getByRole('button', { name: 'This score' }).click()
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
  await page.getByRole('button', { name: 'This score' }).click()
  const menu = page.getByRole('dialog', { name: 'This score' })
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
  assert.equal(
    await page.locator('.status .notice').textContent(),
    '“Flute” didn’t load. Check the network, then try again.',
  )
  assert.ok((await page.evaluate(() => window.started?.made ?? 0)) > 0)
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
  let fail = (): void => undefined
  const isFailing = new Promise<void>((resolve) => {
    fail = resolve
  })
  await page.route('**/later/sounds/**', async (route) => {
    await isFailing
    await route.abort()
  })
  await openSample(page, 'Ode to Joy')
  await page.getByRole('button', { name: 'This score' }).click()
  const asked = page.waitForRequest('**/later/sounds/**')
  await page.getByRole('button', { name: 'Flute, Loads 1.8 MB' }).click()
  await asked
  await page.getByRole('button', { name: 'Piano, Made here' }).click()
  const failed = page.waitForEvent('requestfailed')
  fail()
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
  await page.getByRole('button', { name: 'This score' }).click()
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

test('a file that is no soundfont, a damaged one, and one there is no room for are refused in words, and nothing is kept', async () => {
  const { page, errors } = await openApp(() => {
    navigator.storage.estimate = () =>
      Promise.resolve({ quota: 5_010_000, usage: 5_000_000 })
  })
  await openSample(page, 'Ode to Joy')
  const said = page.getByRole('dialog', { name: 'This score' })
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

test('“Import a sound” in the command list opens “This score” and asks for the file', async () => {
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

test('“This score” has the speed the score plays at and the tempo it opens at', async () => {
  const { page, errors } = await openApp()
  await page.setViewportSize({ width: 1440, height: 900 })
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  await openFrom(page, 'This score')
  const panel = page.getByRole('dialog', { name: 'This score' })
  const speed = panel.getByRole('slider', { name: 'Speed' })
  assert.equal(await speed.inputValue(), '1')
  await speed.fill('0.6')
  await panel.getByText('Speed 60%').waitFor()
  assert.equal(await speed.getAttribute('aria-valuetext'), '60%')
  // The tempo is the first measure's, whatever is selected.
  await page.keyboard.press('Escape')
  await page.keyboard.press('$')
  await openFrom(page, 'This score')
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
  await page.getByRole('button', { name: 'Transpose', exact: true }).click()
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
