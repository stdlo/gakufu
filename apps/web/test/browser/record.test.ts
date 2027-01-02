// Record: a tune played in or from a file, put right over its wave, given a
// beat, and made a score or a MIDI file of.

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { importMidi, type Score } from '@gakufu/core'
import type { Page } from 'playwright'
import { address } from './app.ts'
import {
  dropFile,
  firstVoice,
  microphoneByTheSpeakers,
  openApp,
} from './editorPage.ts'
import { midiKeyboard } from './midiKeyboard.ts'
import { fingerOn, openApp as openOnPhone } from './phonePage.ts'
import { savedScore } from './savedScore.ts'
import { button } from './songPage.ts'
import { soundFile, type Tone } from './soundFile.ts'
import { emptyTrash, inTrash, openTrash, trashOf } from './trash.ts'

// Three quarters and a half, twice, at 120 a minute, from half a second in: C D
// E, G, and then F E D, C.
const TUNE: Tone[] = [
  [72, 0.5, 0.95],
  [74, 1, 1.45],
  [76, 1.5, 1.9],
  [79, 2, 2.95],
  [77, 3.5, 3.95],
  [76, 4, 4.45],
  [74, 4.5, 4.95],
  [72, 5, 5.95],
]

async function goToRecord(page: Page): Promise<void> {
  await page.goto(`${address}#/tools/record`)
  await button(page, 'Import sound').waitFor()
}

const status = (page: Page) => page.getByRole('status')

const recordButton = (page: Page) =>
  page.getByRole('main').getByRole('button', { name: 'Record', exact: true })

const choicePlayed = (page: Page, name: string) =>
  page
    .getByRole('group', { name: 'What do you play?' })
    .getByRole('button', { name, exact: true })

// Strikes two triads on strings, a second apart, and stops the take after.
async function playTriads(page: Page): Promise<void> {
  await page.evaluate(() => window.standIn.allow())
  await page.keyboard.press('Space')
  await page.getByRole('timer').getByText('0:00').waitFor()
  await page.evaluate(() => {
    const { audio, strike } = window.standIn
    const now = (audio?.currentTime ?? 0) + 0.2
    for (const [from, ...chord] of [
      [0, 261.63, 329.63, 392],
      [1, 293.66, 349.23, 440],
    ] as const) {
      for (const hertz of chord) strike(hertz, now + from, now + from + 0.9)
    }
  })
  await page.getByRole('timer').getByText('0:02').waitFor()
  await button(page, 'Stop').click()
}

const hearAgain = (page: Page) =>
  page.getByRole('group', { name: 'Hear it again' })

async function says(page: Page, words: string): Promise<void> {
  await status(page).getByText(words, { exact: true }).waitFor()
}

const steps = (page: Page) => page.getByRole('navigation', { name: 'Steps' })

async function goToStep(page: Page, step: string): Promise<void> {
  await steps(page).getByText(step).click()
}

// The names of the steps that can be gone to.
function stepsOpen(page: Page): Promise<string[]> {
  return steps(page)
    .locator('button:enabled')
    .evaluateAll((buttons) =>
      buttons.map(({ lastChild }) => lastChild?.textContent ?? ''),
    )
}

// The app at the notes heard in a sound file.
async function openTune(page: Page, tones = TUNE, seconds = 6.5) {
  await goToRecord(page)
  await page.getByLabel('Import sound').setInputFiles(soundFile(tones, seconds))
  await page.locator('.timeline').waitFor()
}

async function pressAll(page: Page, ...keys: string[]): Promise<void> {
  for (const key of keys) await page.keyboard.press(key)
}

// The first voice of a score, measure by measure, as "C5 quarter".
function written(score: Score): string[][] {
  return score.measures.map((_, measure) =>
    (firstVoice(score, measure) ?? []).map(({ notes, duration }) => {
      const names = notes.map(({ step, octave }) => `${step}${octave}`)
      const dots = '.'.repeat(duration.dots)
      return `${names.join('+') || 'rest'} ${duration.base}${dots}`
    }),
  )
}

async function makeScore(page: Page): Promise<Score> {
  await goToStep(page, 'Score')
  await button(page, 'Make a score').click()
  await page.locator('.sheet .systems svg').first().waitFor()
  return savedScore(page, 'My tune')
}

test('what is played into the microphone is heard, and is there to put right', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await goToRecord(page)
  await recordButton(page).click()
  await page.getByText('Allow the microphone.').waitFor()
  await page.evaluate(() => window.standIn.allow())
  await page.getByRole('timer').getByText('0:00').waitFor()
  await page.evaluate(() => {
    const { audio, play } = window.standIn
    const now = (audio?.currentTime ?? 0) + 0.2
    for (const [index, hertz] of [523.25, 659.25, 783.99].entries()) {
      play(hertz, now + index * 0.5, now + index * 0.5 + 0.4)
    }
  })
  await page.getByRole('timer').getByText('0:02').waitFor()
  await button(page, 'Stop').click()
  await says(page, '3 notes')
  await page.keyboard.press('ArrowRight')
  await status(page).getByText('C5,').waitFor()
  await page.keyboard.press('ArrowRight')
  await status(page).getByText('E5,').waitFor()
  // The microphone was let go.
  assert.deepEqual(
    await page.evaluate(() =>
      window.standIn.tracks.map(({ readyState }) => readyState),
    ),
    ['ended'],
  )
  assert.deepEqual(errors, [])
})

test('a take names the note it hears while it is recorded, and none in a silence', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await goToRecord(page)
  await page.evaluate(() => window.standIn.allow())
  await page.keyboard.press('Space')
  await page.getByRole('timer').waitFor()
  await page.evaluate(() => {
    const { audio, play } = window.standIn
    const now = audio?.currentTime ?? 0
    play(440, now, now + 1)
  })
  await says(page, 'Hears A4')
  await page.locator('.take-heard:empty').waitFor({ state: 'attached' })
  assert.deepEqual(errors, [])
})

test('chords on a piano recorded as a whistle are said to sound otherwise, and are heard again with nothing recorded anew', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await goToRecord(page)
  const isPressed = (name: string) =>
    choicePlayed(page, name).getAttribute('aria-pressed')
  assert.equal(await isPressed('Whistle or sing'), 'true')
  await playTriads(page)
  const offer = hearAgain(page)
  await offer
    .getByText('This doesn’t sound whistled or sung. Hear it again as')
    .waitFor()
  const asWhistled = await page.locator('.take-said > p').textContent()
  await offer.getByRole('button', { name: 'Piano' }).click()
  await says(page, '6 notes')
  assert.equal(await offer.count(), 0)
  assert.deepEqual(await page.evaluate(() => window.standIn.asked), [
    'microphone',
  ])

  // It is one step for Undo, and the offer is there again with the notes.
  await page.keyboard.press('u')
  await offer.waitFor()
  await says(page, asWhistled ?? '')
  await page.keyboard.press('Shift+U')
  await says(page, '6 notes')
  await goToStep(page, 'Take')
  assert.equal(await isPressed('Piano'), 'true')
  await page.reload()
  await page.getByText('Untitled').click()
  await says(page, '6 notes')
  assert.equal(await offer.count(), 0)
  assert.deepEqual(errors, [])
})

test('a tune blown into the microphone for a guitar is offered as a whistle', async () => {
  const { page, errors } = await openApp()
  await goToRecord(page)
  await choicePlayed(page, 'Guitar').click()
  await page.getByLabel('Import sound').setInputFiles(soundFile(TUNE, 6.5))
  const offer = hearAgain(page)
  await offer.getByText('This doesn’t sound like a guitar.').waitFor()
  await offer.getByRole('button', { name: 'Whistle or sing' }).click()
  await says(page, '8 notes')
  assert.deepEqual(errors, [])
})

test('no note is named while a piano is recorded, since of a chord it would be a wrong one', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await goToRecord(page)
  await choicePlayed(page, 'Piano').click()
  // Every word that stands under the wave, from before the take to its end.
  await page.evaluate(() => {
    const line = document.querySelector('.take-heard')
    const said: string[] = []
    Object.assign(window, { said })
    if (!line) return
    new MutationObserver(() => said.push(line.textContent)).observe(line, {
      childList: true,
      characterData: true,
      subtree: true,
    })
  })
  await playTriads(page)
  await says(page, '6 notes')
  const said = await page.evaluate(() => Reflect.get(window, 'said'))
  assert.deepEqual(
    [...new Set(said)].filter((words) => words !== ''),
    ['Allow the microphone.', 'Piano. The notes come once you stop.'],
  )
  assert.equal(await hearAgain(page).count(), 0)
  assert.deepEqual(errors, [])
})

test('a microphone that is refused says so, and Record can be pressed again', async () => {
  const { page, errors } = await openApp(() => {
    const refusals = ['NotAllowedError', 'NotReadableError']
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      value: () => Promise.reject(new DOMException('No', refusals.shift())),
    })
  })
  await goToRecord(page)
  for (const said of [
    'The browser didn’t allow it. Allow it in its settings.',
    'Microphone busy. Close what uses it, then try again.',
  ]) {
    await page.keyboard.press('Space')
    await page.getByRole('alert').getByText(said, { exact: true }).waitFor()
  }
  assert.equal(await button(page, 'Import sound').isVisible(), true)
  assert.deepEqual(errors, [])
})

test('a take that is recorded can only be stopped or left, and is the one that is there after', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await openTune(page)
  await goToStep(page, 'Take')
  assert.deepEqual(await stepsOpen(page), ['Take', 'Notes', 'Beat', 'Score'])
  await page.evaluate(() => window.standIn.allow())
  await page.keyboard.press('Space')
  await page.getByRole('timer').getByText('0:00').waitFor()
  const enabled = await page
    .locator('.tools-screen :is(button:enabled, a[href], input:enabled)')
    .filter({ visible: true })
    .evaluateAll((controls) =>
      controls.map((control) => control.ariaLabel ?? control.textContent),
    )
  assert.deepEqual(enabled, [
    'Back',
    'Tuner',
    'Metronome',
    'Chords',
    'Record',
    'Stop',
  ])
  assert.equal(await page.getByRole('link', { name: 'Back' }).isVisible(), true)
  const help = page.getByRole('dialog', { name: 'Help' })
  await page.keyboard.press('F1')
  assert.equal(await help.isVisible(), false)
  const options = page.getByRole('dialog', { name: 'Options' })
  await page.keyboard.press('Control+,')
  assert.equal(await options.isVisible(), false)
  await page.evaluate(() => {
    const { audio, play } = window.standIn
    const now = audio?.currentTime ?? 0
    play(880, now + 0.2, now + 0.8)
  })
  await page.getByRole('timer').getByText('0:02').waitFor()
  await button(page, 'Stop').click()
  await says(page, '1 note')
  assert.deepEqual(await stepsOpen(page), ['Take', 'Notes', 'Beat', 'Score'])
  assert.equal(await button(page, 'Help').isEnabled(), true)
  await page.keyboard.press('?')
  await help.waitFor()
  await page.keyboard.press('Control+,')
  await options.waitFor()
  assert.deepEqual(errors, [])
})

test('a file that is dropped while a take is recorded is refused in words that leave Stop in reach, and the take goes on', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await goToRecord(page)
  await recordButton(page).click()
  await page.evaluate(() => window.standIn.allow())
  await page.getByRole('timer').getByText('0:00').waitFor()
  await dropFile(page, 'piece.gakufu', 'Any')
  const said = page.getByRole('alert')
  await said.getByText('No file opens while you record. Stop first.').waitFor()
  await page.getByRole('timer').getByText('0:01').waitFor()
  await button(page, 'Stop').click()

  // Once it is over, a file is read again.
  await page.getByText('No notes heard. Add them, or record again.').waitFor()
  await dropFile(page, 'notes.txt', 'Not music')
  await said.getByText('notes.txt could not be').waitFor()
  assert.deepEqual(errors, [])
})

test('nothing of a tool stands behind the top bar: each face, and each step of Record, starts under it in every look, on a phone, an iPad, and a computer', async () => {
  const { page, errors } = await openApp()
  await openTune(page)
  const behind: string[] = []
  // What a tool shows that starts above the foot of the bar over it.
  const look = async (where: string) => {
    const above = await page.evaluate(() => {
      const bar = document.querySelector('.tools-screen > .bar')
      const foot = bar?.getBoundingClientRect().bottom ?? Infinity
      const shown = '.tools-screen > main, .tools-screen > main *'
      return [...document.querySelectorAll(shown)]
        .filter(
          (part) =>
            part.checkVisibility() &&
            part.getBoundingClientRect().top < foot - 0.5,
        )
        .map(({ localName, classList }) => `${localName}.${classList}`)
    })
    behind.push(...above.map((part) => `${where}: ${part}`))
  }
  for (const settings of [
    { look: 'label' },
    { look: 'material' },
    { look: 'riso' },
    { look: 'sheer', sheer: 'vellum' },
    { look: 'sheer', sheer: 'glass' },
  ]) {
    await page.evaluate(
      (chosen) => localStorage.setItem('gakufu.settings', chosen),
      JSON.stringify(settings),
    )
    for (const [width, height] of [
      [390, 844],
      [820, 1180],
      [1280, 800],
    ] as const) {
      const where = `${settings.sheer ?? settings.look} at ${width}`
      await page.setViewportSize({ width, height })
      for (const tool of ['tuner', 'metronome', 'record']) {
        await page.goto(`${address}#/tools/${tool}`)
        await page.reload()
        await page.locator(`:root[data-look=${settings.look}]`).waitFor()
        await page.locator(`main.${tool} .tool-face`).waitFor()
        await look(`${tool} ${where}`)
      }
      await page.getByText('My tune').click()
      await page.locator('.timeline').waitFor()
      for (const step of ['Notes', 'Beat', 'Score']) {
        await goToStep(page, step)
        await look(`${step} ${where}`)
      }
    }
  }
  assert.deepEqual(behind, [])
  assert.deepEqual(errors, [])
})

test('each answer to “What do you play?” is whole in its own button down to the narrowest phone, in every look', async () => {
  const { page, errors } = await openOnPhone()
  for (const look of ['label', 'material', 'riso', 'sheer']) {
    await goToRecord(page)
    await page.evaluate(
      (chosen) => localStorage.setItem('gakufu.settings', chosen),
      JSON.stringify({ look }),
    )
    await page.reload()
    await page.locator(`:root[data-look=${look}]`).waitFor()
    const answers = page
      .getByRole('group', { name: 'What do you play?' })
      .getByRole('button')
    await answers.first().waitFor()
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 640 })
      const spilt = await answers.evaluateAll((buttons) =>
        buttons
          .filter((button) => {
            const words = document.createRange()
            words.selectNodeContents(button)
            const text = words.getBoundingClientRect()
            const own = button.getBoundingClientRect()
            return text.left < own.left || text.right > own.right
          })
          .map(({ textContent }) => textContent),
      )
      assert.deepEqual(spilt, [], `${look}, ${width} wide`)
    }
  }
  assert.deepEqual(errors, [])
})

test('a take with no notes goes no further than its notes until it has one', async () => {
  const { page, errors } = await openApp()
  await openTune(page, [], 2)
  await page.getByText('No notes heard. Add them, or record again.').waitFor()
  assert.deepEqual(await stepsOpen(page), ['Take', 'Notes'])
  assert.equal(await button(page, 'Next').isDisabled(), true)
  await page.keyboard.press('n')
  await button(page, 'Next').click()
  await status(page).getByText('beats a minute').waitFor()
  // The note is undone where only the beat is seen.
  await page.keyboard.press('u')
  await page.getByRole('img', { name: 'The notes over the wave' }).waitFor()
  assert.deepEqual(await stepsOpen(page), ['Take', 'Notes'])
  assert.deepEqual(errors, [])
})

// The time of the first click after the count of four, told from the first two of
// the count so that what is to sound on it is ready long before.
async function firstBeat(page: Page): Promise<number> {
  await page.waitForFunction(() => window.standIn.clicks.length > 1)
  return page.evaluate(() => {
    const [first, second] = window.standIn.clicks
    if (!first || !second) throw new Error('No count was heard')
    return first.time + 4 * (second.time - first.time)
  })
}

test('a take that is played to the click has its beats, and no click is heard as a note', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await goToRecord(page)
  await page.getByLabel('Beat to play to').selectOption({ label: 'To a click' })
  await page.evaluate(() => window.standIn.allow())
  await page.keyboard.press('Space')
  const downbeat = await firstBeat(page)
  // At 100 beats a minute one lasts six tenths of a second.
  await page.evaluate((from) => {
    for (const [index, hertz] of [523.25, 587.33, 659.25, 783.99].entries()) {
      window.standIn.play(hertz, from + index * 0.6, from + index * 0.6 + 0.5)
    }
  }, downbeat)
  await page.getByRole('timer').getByText('0:03').waitFor()
  await page.keyboard.press('Space')
  await says(page, '4 notes')
  await goToStep(page, 'Score')
  await page.getByLabel('Title').fill('My tune')
  const score = await makeScore(page)
  assert.deepEqual(written(score)[0], [
    'C5 quarter',
    'D5 quarter',
    'E5 quarter',
    'G5 quarter',
  ])
  assert.equal(score.measures[0]?.tempo, 100)
  assert.deepEqual(errors, [])
})

test('the keys of a MIDI keyboard are a take with no recording, there after a reload', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await goToRecord(page)
  await choicePlayed(page, 'MIDI keyboard').click()
  await page.getByLabel('Beat to play to').selectOption({ label: 'To a click' })
  await page.keyboard.press('Space')
  const downbeat = await firstBeat(page)
  await page.evaluate((from) => {
    const { send } = window.standIn
    send([0x90, 60, 90], from)
    send([0x90, 64, 90], from + 0.01)
    send([0x80, 60, 0], from + 0.6)
    send([0x80, 64, 0], from + 0.6)
  }, downbeat)
  await page.getByRole('timer').getByText('0:01').waitFor()
  await page.reload()
  await page.getByText('Untitled').click()
  await says(page, '2 notes')
  assert.equal(await button(page, 'Recording').count(), 0)
  await goToStep(page, 'Score')
  await page.getByLabel('Title').fill('My tune')
  assert.deepEqual(written(await makeScore(page))[0]?.[0], 'C4+E4 quarter')
  assert.deepEqual(errors, [])
})

test('a take that is put right is written as its notes', async () => {
  const { page, errors } = await openApp()
  await openTune(page)
  // The second goes a step down and is joined with the third, the last is
  // deleted, and the fourth is split at its middle.
  await pressAll(page, 'ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowDown')
  await status(page).getByText('C5,').waitFor()
  await page.keyboard.press('j')
  await status(page).getByText('C5, 0.9').waitFor()
  await page.keyboard.press('ArrowRight')
  await status(page).getByText('G5,').waitFor()
  await page.keyboard.press('s')
  await pressAll(page, ...Array.from({ length: 5 }, () => 'ArrowRight'))
  await status(page)
    .getByText(/^C5, (0\.9|1\.0)/)
    .waitFor()
  await page.keyboard.press('Delete')
  await page.keyboard.press('Escape')
  await says(page, '7 notes')

  assert.deepEqual(written(await makeScore(page)), [
    ['C5 quarter', 'C5 half', 'G5 quarter'],
    ['G5 quarter', 'rest quarter', 'F5 quarter', 'E5 quarter'],
    ['D5 quarter', 'rest quarter', 'rest half'],
  ])
  assert.deepEqual(errors, [])
})

test('a mouse moves a note one way at a time, draws a box round several, and undo goes back over both', async () => {
  const { page, errors } = await openApp()
  await openTune(page)
  const box = await page.locator('.timeline').boundingBox()
  assert.ok(box)
  // The whole take is in sight, so a second is this wide.
  const second = box.width / 6.5
  // Goes down the time line until the cursor is over a note.
  const over = async (time: number) => {
    const x = box.x + time * second
    for (let y = box.y + 34; y < box.y + box.height; y += 5) {
      await page.mouse.move(x, y)
      const cursor = await page
        .locator('.timeline')
        .evaluate(({ style }) => style.cursor)
      if (cursor === 'grab') return { x, y }
    }
    throw new Error(`No note at ${time} seconds`)
  }
  const first = await over(0.72)
  await page.mouse.down()
  await page.mouse.move(first.x + 40, first.y + 3, { steps: 4 })
  await page.mouse.up()
  await status(page).getByText('C5, 0.5').waitFor()
  const now = await over(0.72 + 40 / second)
  assert.ok(Math.abs(now.y - first.y) < 10)

  await page.mouse.move(box.x + 4, box.y + 40)
  await page.mouse.down()
  await page.mouse.move(box.x + 3.2 * second, box.y + box.height - 4, {
    steps: 3,
  })
  await page.mouse.up()
  await says(page, '4 notes selected')
  await page.keyboard.press('Delete')
  await says(page, '4 notes')
  await page.keyboard.press('u')
  await says(page, '8 notes')
  await page.keyboard.press('u')
  assert.ok(await over(0.72))
  assert.equal(await button(page, 'Undo').isDisabled(), true)
  await page.keyboard.press('Shift+U')
  await page.keyboard.press('Shift+U')
  await says(page, '4 notes')
  assert.deepEqual(errors, [])
})

test('the beat is set after the notes, by dragging the first one, and then the time signature', async () => {
  const { page, errors } = await openApp()
  // A waltz that starts with a pickup of one beat.
  const waltz: Tone[] = [
    [67, 0.5, 0.95],
    [72, 1, 1.45],
    [76, 1.5, 1.95],
    [79, 2, 2.45],
    [77, 2.5, 3.45],
    [74, 3.5, 3.95],
  ]
  await openTune(page, waltz, 5)
  await button(page, 'Next').click()
  await status(page).getByText('beats a minute').waitFor()
  const box = await page.locator('.timeline').boundingBox()
  assert.ok(box)
  const second = box.width / 5
  // The flag of the first beat goes from the pickup to the note after it.
  await page.mouse.move(box.x + 0.5 * second, box.y + 14)
  await page.mouse.down()
  await page.mouse.move(box.x + 1.02 * second, box.y + 14, { steps: 5 })
  await page.mouse.up()
  await button(page, 'Next').click()
  await page.getByLabel('Time signature').selectOption('3/4')
  const score = await makeScore(page)
  // A recorder has no G4, so all of it is an octave up.
  assert.deepEqual(written(score), [
    ['G5 quarter'],
    ['C6 quarter', 'E6 quarter', 'G6 quarter'],
    ['F6 half', 'D6 quarter'],
  ])
  assert.deepEqual(score.measures[0]?.time, { beats: 3, beatType: 4 })
  assert.deepEqual(errors, [])
})

test('a beat that is tapped along to the take is the beat it has', async () => {
  const { page, errors } = await openApp()
  await openTune(page)
  await button(page, 'Next').click()
  await button(page, 'Tap along').click()
  const tap = button(page, 'Tap each beat')
  await tap.waitFor()
  // Tapped at half the notes, a tap is a half note.
  await page.waitForTimeout(400)
  for (let beat = 0; beat < 5; beat += 1) {
    await page.keyboard.press('t')
    await page.waitForTimeout(980)
  }
  await page.keyboard.press('Space')
  await status(page).getByText('beats a minute').waitFor()
  const said = (await status(page).textContent()) ?? ''
  const tempo = Number.parseInt(said, 10)
  assert.ok(tempo > 54 && tempo < 66, said)
  assert.deepEqual(errors, [])
})

test('a take is there after a reload as it was left', async () => {
  const { page, errors } = await openApp()
  await openTune(page)
  await pressAll(page, 'ArrowRight', 'Delete')
  await says(page, '7 notes')
  await page.reload()
  await page.getByText('1 take uses 1 MB on this device.').waitFor()
  await page.getByText('My tune').click()
  await says(page, '7 notes')
  assert.deepEqual(errors, [])
})

// Waits until the browser keeps the sound of no take.
async function noSoundIsKept(page: Page): Promise<void> {
  await page.waitForFunction(async () => {
    const settled = <Result>(request: IDBRequest<Result>) =>
      new Promise<Result>((resolve) => {
        request.addEventListener('success', () => resolve(request.result))
      })
    const database = await settled(indexedDB.open('gakufu.takes'))
    const sounds = database.transaction('sounds').objectStore('sounds')
    const count = await settled(sounds.count())
    database.close()
    return count === 0
  })
}

test('a take that is deleted can be put back at once, and for 14 days from the trash', async () => {
  const { page, errors } = await openApp()
  await openTune(page)
  await pressAll(page, 'ArrowRight', 'Delete')
  await says(page, '7 notes')
  await goToStep(page, 'Take')
  await button(page, 'Delete My tune').click()
  await status(page).getByText('Deleted “My tune”.').waitFor()
  assert.equal(await page.locator('.timeline').count(), 0)
  await button(page, 'Undo').click()
  await button(page, 'Delete My tune').click()
  await button(page, 'Undo').waitFor()

  const visitAfter = async (hours: number) => {
    await page.clock.setFixedTime(Date.now() + hours * 60 * 60 * 1000)
    await page.reload()
    await button(page, 'Import sound').waitFor()
  }
  await visitAfter(14 * 24 - 1)
  assert.equal(await button(page, 'Delete My tune').count(), 0)
  await openTrash(page)
  assert.match(
    (await inTrash(page, 'My tune').locator('.detail').textContent()) ?? '',
    /^0:07 · .+ · goes (today|tomorrow)$/,
  )
  await button(page, 'Put back').click()
  await page.getByRole('main').getByText('My tune').click()
  await says(page, '7 notes')

  await goToStep(page, 'Take')
  await button(page, 'Delete My tune').click()
  await trashOf(page).waitFor()
  await visitAfter(2 * 14 * 24)
  await noSoundIsKept(page)
  assert.equal(await trashOf(page).count(), 0)
  assert.deepEqual(errors, [])
})

test('“Empty trash” deletes the takes in it for good, but not one that another tab has put back', async () => {
  const { page, errors } = await openApp()
  await openTune(page)
  await goToStep(page, 'Take')
  await button(page, 'Delete My tune').click()
  await openTrash(page)
  const other = await anotherTab(page)
  await openTrash(other)
  await button(other, 'Put back').click()
  await button(other, 'Delete My tune').waitFor()
  await other.close()
  await emptyTrash(page)
  await button(page, 'Delete My tune').click()

  await emptyTrash(page)
  await trashOf(page).waitFor({ state: 'detached' })
  assert.equal(await page.getByText('My tune').count(), 0)
  await noSoundIsKept(page)
  assert.deepEqual(errors, [])
})

const TAKEN = 'This take is open in another tab.'

// Another tab of the same browser, at Record.
async function anotherTab(page: Page): Promise<Page> {
  const other = await page.context().newPage()
  await goToRecord(other)
  return other
}

test('a take is open in one tab at a time, which another takes over with all that was put right', async () => {
  const { page, errors } = await openApp()
  await openTune(page)
  await pressAll(page, 'ArrowRight', 'Delete')
  await says(page, '7 notes')
  const other = await anotherTab(page)
  await other.getByText('My tune').click()
  await other.getByRole('alert').getByText(TAKEN).waitFor()
  assert.equal(await other.locator('.timeline').count(), 0)

  await button(other, 'Open it here').click()
  await says(other, '7 notes')
  await page.getByRole('alert').getByText(TAKEN).waitFor()
  assert.equal(await page.locator('.timeline').count(), 0)
  await pressAll(other, 'ArrowRight', 'Delete')
  await says(other, '6 notes')

  await button(page, 'Open it here').click()
  await says(page, '6 notes')
  await other.getByRole('alert').getByText(TAKEN).waitFor()

  // Once it is left it can be opened anywhere.
  await button(page, 'Tuner').click()
  await other.reload()
  await other.getByText('My tune').click()
  await says(other, '6 notes')
  assert.deepEqual(errors, [])
})

test('a take that is deleted in one tab is closed in the other, and comes back with what was put right there', async () => {
  const { page, errors } = await openApp()
  await openTune(page)
  const other = await anotherTab(page)
  await other.getByText('My tune').waitFor()
  await pressAll(page, 'ArrowRight', 'Delete')
  await says(page, '7 notes')
  await button(other, 'Delete My tune').click()
  await button(other, 'Undo').waitFor()
  await button(page, 'Open it here').click()
  await page.getByRole('alert').getByText('This take was deleted.').waitFor()
  await button(other, 'Undo').click()
  await other.getByText('My tune').click()
  await says(other, '7 notes')
  assert.deepEqual(errors, [])
})

test('a take that another tab takes over while it is recorded ends, and is whole there', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await goToRecord(page)
  await page.evaluate(() => window.standIn.allow())
  await page.keyboard.press('Space')
  await page.getByRole('timer').getByText('0:00').waitFor()
  await page.evaluate(() => {
    const { audio, play } = window.standIn
    const now = audio?.currentTime ?? 0
    play(880, now + 0.2, now + 0.8)
  })
  await page.getByRole('timer').getByText('0:03').waitFor()
  const other = await anotherTab(page)
  await other.getByText('Untitled').click()
  await button(other, 'Open it here').click()
  await says(other, '1 note')
  await page.getByRole('alert').getByText(TAKEN).waitFor()
  assert.equal(await page.getByRole('timer').count(), 0)
  assert.deepEqual(errors, [])
})

test('a page shown again as the browser kept it reads its take afresh', async () => {
  const { page, errors } = await openApp()
  await openTune(page)
  const loaded = page.waitForEvent('load')
  await page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent('pageshow', { persisted: true }),
    ),
  )
  await loaded
  await page.getByText('My tune').click()
  await says(page, '8 notes')
  assert.deepEqual(errors, [])
})

test('a press of Record and Stop leaves no take', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await goToRecord(page)
  await page.evaluate(() => window.standIn.allow())
  await pressAll(page, 'Space')
  await button(page, 'Stop').waitFor()
  await page.getByRole('timer').getByText('0:00').waitFor()
  await pressAll(page, 'Space')
  await page.getByRole('alert').getByText('Nothing was recorded.').waitFor()
  assert.equal(await page.getByText('Untitled').count(), 0)
  assert.deepEqual(errors, [])
})

test('a page that is closed while it records keeps what was played', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await goToRecord(page)
  await page.evaluate(() => window.standIn.allow())
  await page.keyboard.press('Space')
  await page.getByRole('timer').getByText('0:00').waitFor()
  await page.evaluate(() => {
    const { audio, play } = window.standIn
    const now = audio?.currentTime ?? 0
    play(880, now + 0.2, now + 0.8)
  })
  await page.getByRole('timer').getByText('0:03').waitFor()
  await page.reload()
  await page.getByText('Untitled').click()
  await says(page, '1 note')
  assert.deepEqual(errors, [])
})

test('a sound file there is no room for is said to be refused, and nothing of it is listed', async () => {
  const { page, errors } = await openApp(() => {
    const { put } = IDBObjectStore.prototype
    // There is room for two lots of sound.
    let lots = 2
    IDBObjectStore.prototype.put = function (...given) {
      if (this.name === 'sounds') lots -= 1
      if (lots < 0) throw new DOMException('No room', 'QuotaExceededError')
      return put.apply(this, given)
    }
  })
  await goToRecord(page)
  await page.getByLabel('Import sound').setInputFiles(soundFile(TUNE, 6.5))
  await page
    .getByRole('alert')
    .getByText('This device has no room for more.')
    .waitFor()
  await noSoundIsKept(page)
  await page.reload()
  await button(page, 'Import sound').waitFor()
  assert.equal(await page.getByText('My tune').count(), 0)
  assert.deepEqual(errors, [])
})

test('a title that is typed leaves the music as it was drawn', async () => {
  const { page, errors } = await openApp()
  await openTune(page)
  await goToStep(page, 'Score')
  await page.locator('.take-music .systems svg').first().waitFor()
  await page.evaluate(() => {
    const music = document.querySelector('.take-music .systems')
    if (!(music instanceof HTMLElement)) return
    new MutationObserver(() => {
      music.dataset.redrawn = 'yes'
    }).observe(music, { childList: true, subtree: true })
  })
  await page.getByLabel('Title').fill('')
  await page.getByLabel('Title').pressSequentially('Our tune')
  // What the letters set off is over once the page is idle.
  await page.evaluate(
    () => new Promise((resolve) => requestIdleCallback(resolve)),
  )
  const music = page.locator('.take-music .systems')
  assert.equal(await music.getAttribute('data-redrawn'), null)
  // It is drawn again for what it is made of.
  await page.getByLabel('Key').selectOption('G major')
  await page.locator('.take-music .systems[data-redrawn]').waitFor()
  assert.deepEqual(errors, [])
})

test('two presses on “Make a score” make one', async () => {
  const { page, errors } = await openApp()
  await openTune(page)
  await goToStep(page, 'Score')
  await button(page, 'Make a score').dblclick()
  await page.locator('.sheet .systems svg').first().waitFor()
  await page.goto(`${address}#/`)
  const made = page.getByRole('link', { name: /^My tune/ })
  await made.first().waitFor()
  assert.equal(await made.count(), 1)
  assert.deepEqual(errors, [])
})

test('a take is saved as a MIDI file with every note where it was played', async () => {
  const { page, errors } = await openApp()
  await openTune(page)
  await goToStep(page, 'Score')
  const [saved] = await Promise.all([
    page.waitForEvent('download'),
    button(page, 'Save MIDI').click(),
  ])
  assert.equal(saved.suggestedFilename(), 'My tune.mid')
  const { score } = importMidi(await readFile(await saved.path()), 'midi')
  assert.deepEqual(written(score), [
    ['C5 quarter', 'D5 quarter', 'E5 quarter', 'G5 quarter'],
    ['G5 quarter', 'rest quarter', 'F5 quarter', 'E5 quarter'],
    ['D5 quarter', 'C5 half', 'rest quarter'],
  ])
  assert.deepEqual(errors, [])
})

test('two taps add a note, a finger on it moves the note, and one on nothing the time line', async () => {
  const { page, errors } = await openOnPhone()
  await openTune(page, [[72, 0.5, 0.95]], 6)
  const box = await page.locator('.timeline').boundingBox()
  assert.ok(box)
  const finger = await fingerOn(page)
  const place = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  const tap = async () => {
    await finger.down(place)
    await finger.up()
  }
  await tap()
  await tap()
  await status(page).getByText('0.40 s').waitFor()
  const pitch = async () => (await status(page).textContent())?.split(',')[0]
  const added = await pitch()

  // It goes up with the finger, and nothing is scrolled or moved in time.
  await finger.down({ x: place.x + 8, y: place.y })
  await finger.by(3, -60)
  await finger.up()
  assert.notEqual(await pitch(), added)
  await status(page).getByText('0.40 s').waitFor()
  assert.equal(await page.evaluate(() => scrollY), 0)

  const strip = () =>
    page
      .locator('.overview')
      .evaluate((canvas) =>
        canvas instanceof HTMLCanvasElement ? canvas.toDataURL() : '',
      )
  await button(page, 'Zoom in').tap()
  await page.waitForTimeout(100)
  const before = await strip()
  await finger.down({ x: box.x + box.width - 30, y: box.y + box.height - 20 })
  await finger.by(-150, 0)
  await finger.up()
  await page.waitForTimeout(100)
  assert.notEqual(await strip(), before)
  await status(page).getByText('0.40 s').waitFor()
  assert.deepEqual(errors, [])
})

// A take that is longer than a phone shows at once.
const LONG_SECONDS = 12

// The time line on a phone, with a finger on it.
async function timelineOn(page: Page) {
  const box = await page.locator('.timeline').boundingBox()
  assert.ok(box)
  const finger = await fingerOn(page)
  const picture = () =>
    page
      .locator('.timeline')
      .evaluate((canvas) =>
        canvas instanceof HTMLCanvasElement ? canvas.toDataURL() : '',
      )
  // Waits until a swipe has changed what is drawn.
  const swipe = async (from: { x: number; y: number }, across: number) => {
    const before = await picture()
    await finger.down({ x: box.x + from.x, y: box.y + from.y })
    await finger.by(across, 0)
    await finger.up()
    await page.waitForFunction((was) => {
      const canvas = document.querySelector('.timeline')
      return canvas instanceof HTMLCanvasElement && canvas.toDataURL() !== was
    }, before)
  }
  const tap = async (x: number, y: number) => {
    await finger.down({ x: box.x + x, y: box.y + y })
    await finger.up()
  }
  return { box, finger, swipe, tap }
}

test('by touch a swipe over the beats moves the view or the line, and only a beat that was tapped is dragged', async () => {
  const { page, errors } = await openOnPhone()
  const steady = Array.from({ length: 22 }, (_, index): Tone => {
    const start = 0.5 + index / 2
    return [72 + (index % 3), start, start + 0.45]
  })
  await openTune(page, steady, LONG_SECONDS)
  await goToStep(page, 'Beat')
  await status(page).getByText('120 beats a minute').waitFor()
  const { box, finger, swipe, tap } = await timelineOn(page)
  const undo = button(page, 'Undo')
  for (const x of [120, 131, 142, 153]) {
    await swipe({ x, y: 160 }, -40)
    await swipe({ x, y: 15 }, 30)
  }
  assert.equal(await undo.isDisabled(), true)
  await says(page, '120 beats a minute')

  await tap(200, 160)
  await status(page)
    .getByText(/, beat \d+ chosen$/)
    .waitFor()
  assert.equal(await undo.isDisabled(), true)
  await finger.down({ x: box.x + 200, y: box.y + 160 })
  await finger.by(14, 0)
  await finger.up()
  await page.getByRole('button', { name: 'Undo', disabled: false }).waitFor()
  assert.deepEqual(errors, [])
})

test('by touch a swipe that starts on a note or beside it moves the view, and a pencil drags the note', async () => {
  const { page, errors } = await openOnPhone()
  await openTune(page, [[72, 2.5, 3.5]], LONG_SECONDS)
  const { box, swipe, tap } = await timelineOn(page)
  // Eight seconds are in sight, and the only pitch is in the middle of what is
  // under the ruler.
  const x = (3 * box.width) / 8
  const y = 30 + (box.height - 30) / 2
  const undo = button(page, 'Undo')
  for (const beside of [0, 16]) {
    await swipe({ x, y: y + beside }, -60)
    await swipe({ x: x - 60, y: y + beside }, 90)
  }
  await says(page, '1 note')
  assert.equal(await undo.isDisabled(), true)

  const session = await page.context().newCDPSession(page)
  const pencil = (type: 'Pressed' | 'Moved' | 'Released', across: number) =>
    session.send('Input.dispatchMouseEvent', {
      type: `mouse${type}`,
      x: box.x + x + across,
      y: box.y + y,
      button: 'left',
      buttons: type === 'Released' ? 0 : 1,
      clickCount: 1,
      pointerType: 'pen',
    })
  await pencil('Pressed', 0)
  await pencil('Moved', 20)
  await pencil('Moved', 40)
  await pencil('Released', 40)
  await status(page).getByText('C5,').waitFor()
  assert.equal(await undo.isEnabled(), true)
  await undo.tap()
  await tap(x, y)
  await status(page).getByText('C5,').waitFor()
  assert.deepEqual(errors, [])
})
