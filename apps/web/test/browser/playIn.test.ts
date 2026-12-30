// Reading a PDF, and playing in from a MIDI instrument or a microphone.

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { newScore, scoreToFile, writeTake, type Score } from '@gakufu/core'
import type { Page } from 'playwright'
import { savedScore, scoreDeleted } from './savedScore.ts'
import {
  ANOTHER_WAY,
  EMPTY_MEASURE,
  EMPTY_STAVES,
  audioSession,
  firstVoice,
  microphoneByTheSpeakers,
  newPianoScore,
  newRecorderScore,
  openApp,
  openFrom,
  openPlayIn,
  openSample,
  settled,
  staffMeasures,
  startFromMicrophone,
  stopClockIn,
  takeIsOver,
} from './editorPage.ts'
import { breakableSound } from './breakableSound.ts'

test('importing a PDF offers the scripts as another way, and asks for a service only when unfolded', async () => {
  const { page, errors } = await openApp()
  await page.getByRole('button', { name: 'Import PDF' }).click()
  const windows = page.getByRole('link', { name: 'for Windows' })
  assert.equal(await windows.isVisible(), false)
  await page.getByText(ANOTHER_WAY).click()
  for (const [link, name, firstLine] of [
    ['for Windows', 'convert.ps1', '<#'],
    ['for Mac, Linux, or WSL', 'convert.sh', '#!/bin/sh'],
  ] as const) {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('link', { name: link }).click(),
    ])
    assert.equal(download.suggestedFilename(), name)
    const content = await readFile(await download.path(), 'utf8')
    assert.equal(content.split('\n')[0], firstLine)
  }
  const address = page.getByLabel('Address')
  assert.equal(await address.isVisible(), false)
  await page.getByText('Or an import service').click()
  assert.equal(await address.isVisible(), true)
  assert.deepEqual(errors, [])
})

// Stands a MIDI keyboard in for the one the test browser lacks, and
// notes what the page asks the browser for and the clicks it plays.
function midiKeyboard(): void {
  const keyboard = (name: string, isInUse = false) =>
    Object.assign(new EventTarget(), {
      id: name,
      name,
      state: 'connected',
      open: () =>
        isInUse
          ? Promise.reject(new DOMException('In use', 'InvalidAccessError'))
          : Promise.resolve(),
    })
  const keys = keyboard('Test Keys')
  // A MIDI message, stamped as sent at a time of the page's clock if one
  // is given.
  const message = (bytes: number[], sent?: number) => {
    const event = new Event('midimessage')
    Object.defineProperty(event, 'data', { value: new Uint8Array(bytes) })
    if (sent !== undefined) {
      Object.defineProperty(event, 'timeStamp', { value: sent })
    }
    return event
  }
  const inputs = new Map([[keys.id, keys]])
  const access = Object.assign(new EventTarget(), { inputs })
  const standIn: Window['standIn'] = {
    asked: [],
    audio: undefined,
    clicks: [],
    unplug(name = keys.id) {
      const pulled = inputs.get(name)
      if (!pulled) return
      pulled.state = 'disconnected'
      inputs.delete(name)
      const change = new Event('statechange')
      Object.defineProperty(change, 'port', { value: pulled })
      access.dispatchEvent(change)
    },
    plug: (name, isInUse) => inputs.set(name, keyboard(name, isInUse)),
    allow: () => undefined,
    play: () => undefined,
    strike: () => undefined,
    holdsTranscribing: false,
    transcribe: () => undefined,
    tracks: [],
    speakers: '',
    send(bytes, time) {
      const stamp = standIn.audio?.getOutputTimestamp()
      if (time === undefined || !stamp) {
        keys.dispatchEvent(message(bytes))
        return
      }
      const { contextTime = 0, performanceTime = 0 } = stamp
      keys.dispatchEvent(
        message(bytes, performanceTime + (time - contextTime) * 1000),
      )
    },
    sendLater(bytes, milliseconds) {
      keys.dispatchEvent(message(bytes, performance.now() + milliseconds))
    },
  }
  window.standIn = standIn
  Object.defineProperty(navigator, 'requestMIDIAccess', {
    value: () => {
      standIn.asked.push('midi')
      return Promise.resolve(access)
    },
  })
  // The user has not yet been asked about anything.
  Object.defineProperty(Permissions.prototype, 'query', {
    value: () => Promise.resolve({ state: 'prompt' }),
  })
  const getUserMedia = navigator.mediaDevices.getUserMedia.bind(
    navigator.mediaDevices,
  )
  Object.defineProperty(MediaDevices.prototype, 'getUserMedia', {
    value: (constraints: MediaStreamConstraints) => {
      standIn.asked.push('microphone')
      return getUserMedia(constraints)
    },
  })
  window.AudioContext = class extends AudioContext {
    constructor(options?: AudioContextOptions) {
      super(options)
      standIn.audio = this
    }
  }
  const start = AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start = function startNoted(when = 0) {
    standIn.clicks.push({ rate: this.playbackRate.value, time: when })
    start.call(this, when)
  }
}

// The time on the page's audio clock, which a take is played and heard by.
function audioTime(page: Page): Promise<number> {
  return page.evaluate(() => window.standIn.audio?.currentTime ?? 0)
}

// Waits until the page's audio clock has reached a time.
async function audioReaches(page: Page, time: number): Promise<void> {
  await page.waitForFunction(
    (reached) => (window.standIn.audio?.currentTime ?? 0) >= reached,
    time,
  )
}

// The MIDI messages for a key going down and coming up, and the keys
// the tests play.
const KEYS = { on: 0x90, off: 0x80, g5: 79, a5: 81, b5: 83, c6: 84 }

function namesAndLengths(score: Score, measure: number) {
  return firstVoice(score, measure)?.map((event) => [
    event.notes.map((note) => `${note.step}${note.octave}`).join('+'),
    event.duration.base,
  ])
}

test('playing in asks the browser for nothing until Start is pressed', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await newRecorderScore(page, 'Asked')
  await openPlayIn(page)
  await page.getByLabel('From').selectOption('microphone')
  await page.getByLabel('From').selectOption('')
  await page.getByText('In steps, one by one').click()
  assert.deepEqual(await page.evaluate(() => window.standIn.asked), [])

  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByRole('button', { name: 'Stop' }).waitFor()
  assert.deepEqual(await page.evaluate(() => window.standIn.asked), ['midi'])
  assert.deepEqual(errors, [])
})

test('closing the panel ends what was started from it', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await newRecorderScore(page, 'Closed')
  await openPlayIn(page)
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByText('Counting in').waitFor()
  await page.getByRole('button', { name: 'Close' }).click()
  await page.getByRole('button', { name: 'Play in' }).click()
  await page.getByRole('button', { name: 'Start' }).waitFor()
  await page.getByRole('button', { name: 'Close' }).click()
  // The score is its own again: a typed note is written.
  await page.keyboard.press('n')
  await page.keyboard.press('g')
  assert.deepEqual(namesAndLengths(await savedScore(page, 'Closed'), 0), [
    ['G5', 'quarter'],
    ['', 'quarter'],
    ['', 'half'],
  ])
  assert.deepEqual(errors, [])
})

test('in steps, each key of a MIDI instrument writes a note at the cursor, and keys held together a chord', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await newRecorderScore(page, 'Steps')
  await openPlayIn(page)
  await page.getByText('In steps, one by one').click()
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByText('Each key writes a note.').waitFor()
  await page.evaluate(({ on, off, g5, a5, c6 }) => {
    const { send } = window.standIn
    send([on, g5, 90])
    // A key let go is also sent as one pressed with no force.
    send([on, g5, 0])
    // The sustain pedal going down.
    send([0xb0, 64, 127])
    send([on, a5, 90])
    send([on, c6, 90])
    send([off, a5, 0])
    send([off, c6, 0])
  }, KEYS)
  // The length is changed as it is for typed notes, and Escape ends it.
  await page.keyboard.press('6')
  await page.evaluate(({ on, b5 }) => window.standIn.send([on, b5, 90]), KEYS)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Start' }).waitFor()
  await page.evaluate(({ on, g5 }) => window.standIn.send([on, g5, 90]), KEYS)

  const score = await savedScore(page, 'Steps')
  assert.deepEqual(namesAndLengths(score, 0), [
    ['G5', 'quarter'],
    ['A5+C6', 'quarter'],
    ['B5', 'half'],
  ])
  assert.deepEqual(errors, [])
})

test('a take played to the click on a MIDI instrument is written into its measure, and undone in one step', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await newRecorderScore(page, 'Take')
  await openPlayIn(page)
  await page.getByLabel('Tempo, in beats a minute').fill('120')
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByText('Counting in').waitFor()
  await page.waitForFunction(() => window.standIn.clicks.length >= 4)
  const clicks = await page.evaluate(() => window.standIn.clicks.slice(0, 4))
  const [first = { rate: 0, time: 0 }] = clicks
  // One measure of four quarters at 120 is counted in, its first click
  // at full speed and the others at half, which sounds lower.
  assert.deepEqual(
    clicks.map(({ rate, time }) => [
      rate,
      Math.round((time - first.time) * 1000),
    ]),
    [
      [1, 0],
      [0.5, 500],
      [0.5, 1000],
      [0.5, 1500],
    ],
  )
  await page.locator('.playhead').waitFor()
  // A typed note is refused while the take runs.
  await page.keyboard.press('n')
  await page.getByText('Playing in. Stop or Esc').waitFor()

  // G a little late, A a little early, and B held for two beats.
  await page.evaluate(
    ({ downbeat, on, off, g5, a5, b5 }) => {
      const { send } = window.standIn
      send([on, g5, 90], downbeat + 0.04)
      send([off, g5, 0], downbeat + 0.45)
      send([on, a5, 90], downbeat + 0.46)
      send([off, a5, 0], downbeat + 0.97)
      send([on, b5, 90], downbeat + 1.01)
      send([off, b5, 0], downbeat + 1.98)
    },
    { downbeat: first.time + 2, ...KEYS },
  )
  await page.getByRole('button', { name: 'Stop' }).click()
  await page.getByRole('button', { name: 'Start' }).waitFor()
  assert.deepEqual(namesAndLengths(await savedScore(page, 'Take'), 0), [
    ['G5', 'quarter'],
    ['A5', 'quarter'],
    ['B5', 'half'],
  ])

  await page.keyboard.press('Control+z')
  assert.deepEqual(namesAndLengths(await savedScore(page, 'Take'), 0), [
    ['', 'whole'],
  ])
  assert.deepEqual(errors, [])
})

test('a MIDI instrument that is unplugged ends the take, with what was played kept', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await newRecorderScore(page, 'Pulled')
  await openPlayIn(page)
  await page.getByLabel('Tempo, in beats a minute').fill('240')
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByRole('dialog').getByText('Playing in. Stop').waitFor()
  // The first beat's key is still down when the cable is pulled.
  await page.evaluate(({ on, g5 }) => {
    const { clicks, send, unplug } = window.standIn
    send([on, g5, 90], (clicks[0]?.time ?? 0) + 1)
    unplug()
  }, KEYS)
  await page.getByText('MIDI instrument disconnected').waitFor()
  await page.getByRole('button', { name: 'Start' }).waitFor()
  const [first] = namesAndLengths(await savedScore(page, 'Pulled'), 0) ?? []
  assert.equal(first?.[0], 'G5')
  assert.deepEqual(errors, [])
})

test('of several MIDI instruments, only the one played or the last one ends the take when unplugged', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await newRecorderScore(page, 'Several')
  await openPlayIn(page)
  await page.evaluate(() => {
    window.standIn.plug('Spare One')
    window.standIn.plug('Spare Two')
  })
  await page.getByLabel('Tempo, in beats a minute').fill('240')
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByRole('dialog').getByText('Playing in. Stop').waitFor()
  await page.evaluate(({ on, off, g5, a5 }) => {
    const { clicks, send, unplug } = window.standIn
    const downbeat = (clicks[0]?.time ?? 0) + 1
    send([on, g5, 90], downbeat)
    unplug('Spare One')
    send([off, g5, 0], downbeat + 0.25)
    send([on, a5, 90], downbeat + 0.25)
    send([off, a5, 0], downbeat + 0.5)
  }, KEYS)
  // The notes played so far are written four times a second: once both
  // are drawn, the take has gone on past the unplugging.
  await page.locator('.systems .vf-notehead').nth(1).waitFor()
  assert.equal(
    await page.getByRole('dialog').getByText('Playing in. Stop').isVisible(),
    true,
  )
  await page.evaluate(() => window.standIn.unplug())
  await page.getByText('MIDI instrument disconnected').waitFor()
  await page.getByRole('button', { name: 'Start' }).waitFor()
  const notes = namesAndLengths(await savedScore(page, 'Several'), 0)
  assert.deepEqual(notes?.slice(0, 2), [
    ['G5', 'quarter'],
    ['A5', 'quarter'],
  ])
  assert.deepEqual(errors, [])
})

test('a MIDI instrument another program holds is told of, and the others are heard', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await newRecorderScore(page, 'In use')
  await openPlayIn(page)
  await page.evaluate(() => window.standIn.plug('Taken Keys', true))
  await page.getByText('In steps, one by one').click()
  await page.getByRole('button', { name: 'Start' }).click()
  await page
    .getByText('Not heard, maybe in use elsewhere: Taken Keys.')
    .waitFor()
  await page.evaluate(({ on, g5 }) => window.standIn.send([on, g5, 90]), KEYS)
  await page.getByRole('button', { name: 'Stop' }).click()
  const notes = namesAndLengths(await savedScore(page, 'In use'), 0)
  assert.deepEqual(notes?.[0], ['G5', 'quarter'])

  // Chosen by itself, there is nothing to hear.
  await page.getByLabel('From').selectOption('Taken Keys')
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByText('MIDI instrument busy').waitFor()
  await page.getByRole('button', { name: 'Start' }).waitFor()
  assert.deepEqual(errors, [])
})

test('with the chosen MIDI instrument gone and another connected, Start says so', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await newRecorderScore(page, 'Another')
  await openPlayIn(page)
  // The first Start is when the browser tells the page their names.
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByRole('button', { name: 'Stop' }).click()
  await page.getByLabel('From').selectOption('Test Keys')
  await page.evaluate(() => {
    window.standIn.unplug()
    window.standIn.plug('Other Keys')
  })
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByText('That MIDI instrument is gone').waitFor()
  assert.equal(await page.getByLabel('From').inputValue(), '')
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByText('Counting in').waitFor()
  assert.deepEqual(errors, [])
})

test('in steps, a key whose release is never heard does not hold the next notes to its chord', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await newRecorderScore(page, 'Stuck')
  await openPlayIn(page)
  await page.getByText('In steps, one by one').click()
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByText('Each key writes a note.').waitFor()
  await page.evaluate(({ on, g5 }) => window.standIn.send([on, g5, 90]), KEYS)
  // The next keys are struck more than two seconds later.
  await page.evaluate(({ on, off, a5, b5 }) => {
    const { sendLater } = window.standIn
    sendLater([on, a5, 90], 2100)
    sendLater([off, a5, 0], 2100)
    sendLater([on, b5, 90], 2100)
  }, KEYS)
  assert.deepEqual(namesAndLengths(await savedScore(page, 'Stuck'), 0), [
    ['G5', 'quarter'],
    ['A5', 'quarter'],
    ['B5', 'quarter'],
    ['', 'quarter'],
  ])
  assert.deepEqual(errors, [])
})

test('during a take nothing else changes the score, and the reason stays in sight', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await page.clock.install()
  await newRecorderScore(page, 'Held')
  await openPlayIn(page)
  await page.getByRole('button', { name: 'Fingering' }).click()
  await page.getByLabel('Look up a chord').fill('C')
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByRole('dialog').getByText('Playing in. Stop').waitFor()
  await page
    .getByRole('button', { name: /^Insert C/ })
    .first()
    .click()
  const reason = page.locator('.status').getByText('Playing in. Stop or Esc')
  await reason.waitFor()
  // The notes played so far are written again four times a second: the
  // test moves the page's clock on past three of those.
  await page.clock.runFor(900)
  await settled(page)
  assert.equal(await reason.isVisible(), true)
  await page.getByRole('button', { name: 'Stop' }).click()
  await reason.waitFor({ state: 'hidden' })
  assert.deepEqual(namesAndLengths(await savedScore(page, 'Held'), 0), [
    ['', 'whole'],
  ])
  assert.deepEqual(errors, [])
})

test('opening another popover does not end a take, and Escape then does', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await page.setViewportSize({ width: 1440, height: 900 })
  await newRecorderScore(page, 'Kept on')
  await openPlayIn(page)
  await page.getByRole('button', { name: 'Start' }).click()
  const stop = page.getByRole('button', { name: 'Stop' })
  await stop.waitFor()
  for (const name of ['Transpose', 'Options']) {
    await openFrom(page, name)
    assert.equal(await stop.isVisible(), true)
  }
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Start' }).waitFor()
  assert.deepEqual(errors, [])
})

test('a take leaves the playback at the speed its slider shows', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await newRecorderScore(page, 'Slow')
  await page.keyboard.press('n')
  for (const key of ['g', 'a', 'b', 'a']) await page.keyboard.press(key)
  await page.keyboard.press('Escape')
  await page.getByRole('slider', { name: 'Playback speed' }).fill('0.5')
  await openPlayIn(page)
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByText('Counting in').waitFor()
  await page.getByRole('button', { name: 'Stop' }).click()
  await page.getByRole('button', { name: 'Close' }).click()
  await page.evaluate(() => {
    const { standIn } = window
    standIn.clicks = []
    const { start } = AudioScheduledSourceNode.prototype
    AudioScheduledSourceNode.prototype.start = function noted(when = 0) {
      standIn.clicks.push({ rate: 1, time: when })
      start.call(this, when)
    }
  })
  for (let note = 0; note < 3; note += 1) await page.keyboard.press('ArrowLeft')
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  // Two notes have been started, at two times.
  await page.waitForFunction(
    () => new Set(window.standIn.clicks.map(({ time }) => time)).size >= 2,
  )
  const starts = await page.evaluate(() => [
    ...new Set(
      window.standIn.clicks.map(({ time }) => Math.round(time * 100) / 100),
    ),
  ])
  const [first = 0, second = 0] = starts.toSorted((a, b) => a - b)
  // A quarter at 120 lasts half a second, and twice that at half speed.
  assert.equal(Math.round((second - first) * 10) / 10, 1)
  assert.deepEqual(errors, [])
})

test('the tempo box can be emptied and typed in, and left empty takes the score’s tempo', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await newRecorderScore(page, 'Tempo')
  await openPlayIn(page)
  const box = page.getByLabel('Tempo, in beats a minute')
  assert.equal(await box.inputValue(), '120')
  await box.focus()
  for (let key = 0; key < 3; key += 1) await page.keyboard.press('Delete')
  await page.keyboard.press('End')
  for (let key = 0; key < 3; key += 1) await page.keyboard.press('Backspace')
  assert.equal(await box.inputValue(), '')
  await page.keyboard.type('90')
  assert.equal(await box.inputValue(), '90')
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Tab')
  assert.equal(await box.inputValue(), '120')

  // In 6/8 the same tempo is fewer beats, each a dotted quarter.
  await page.getByRole('button', { name: 'Close' }).click()
  await page.keyboard.press(':')
  await page.keyboard.type('time 6/8')
  await page.keyboard.press('Enter')
  await openPlayIn(page)
  assert.equal(await box.inputValue(), '80')
  assert.deepEqual(errors, [])
})

test('a MIDI take on a piano part goes to the selected staff, or to both when asked', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await page.getByRole('button', { name: 'New score' }).click()
  await page.getByLabel('Title').fill('Hands')
  await page.getByLabel('Instrument').selectOption('piano')
  await page.getByRole('button', { name: 'Make a score' }).click()
  await page.locator('.systems svg').first().waitFor()
  await openPlayIn(page)
  await page.getByLabel('Tempo, in beats a minute').fill('240')
  const oneStaff = page.getByLabel('This staff only')
  assert.equal(await oneStaff.isChecked(), true)
  // C3 and C5 together on the first beat, and what each staff then has.
  const take = async () => {
    await page.evaluate(() => {
      window.standIn.clicks = []
    })
    await page.getByRole('button', { name: 'Start' }).click()
    await page.getByRole('dialog').getByText('Playing in. Stop').waitFor()
    await page.evaluate(({ on, off }) => {
      const { clicks, send } = window.standIn
      const downbeat = (clicks[0]?.time ?? 0) + 1
      for (const key of [48, 72]) {
        send([on, key, 90], downbeat)
        send([off, key, 0], downbeat + 0.24)
      }
    }, KEYS)
    await page.getByRole('button', { name: 'Stop' }).click()
    const score = await savedScore(page, 'Hands')
    return score.parts[0]?.staves.map((staff) =>
      staff.measures[0]?.voices[0]?.events[0]?.notes.map(
        ({ step, octave }) => step + octave,
      ),
    )
  }
  assert.deepEqual(await take(), [['C3', 'C5'], []])
  await page.keyboard.press('Control+z')
  await page.getByText('Both, split at middle C').click()
  assert.deepEqual(await take(), [['C5'], ['C3']])
  assert.deepEqual(errors, [])
})

test('with measures selected on both staves, a take goes to both unless told otherwise', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await openSample(page, 'Ode to Joy')
  await openPlayIn(page)
  const both = page.getByLabel('Both, split at middle C')
  assert.equal(await both.isChecked(), false)
  await page.getByRole('button', { name: 'Close' }).click()
  await page.keyboard.press('m')
  await page.keyboard.press('m')
  await page.getByRole('button', { name: 'Play in' }).click()
  assert.equal(await both.isChecked(), true)
  await page.getByText('This staff only').click()
  assert.equal(await both.isChecked(), false)
  assert.deepEqual(errors, [])
})

test('where a piano take goes is kept for the next score', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await openSample(page, 'Ode to Joy')
  await openPlayIn(page)
  await page.getByText('Both, split at middle C').click()
  await page.reload()
  await page.locator('.systems svg').first().waitFor()
  await openPlayIn(page)
  const both = page.getByLabel('Both, split at middle C')
  assert.equal(await both.isChecked(), true)
  assert.deepEqual(errors, [])
})

test('a browser with no Web MIDI says so in words, and the score is still edited', async () => {
  const { page, errors } = await openApp(() => {
    Reflect.deleteProperty(Navigator.prototype, 'requestMIDIAccess')
  })
  await newRecorderScore(page, 'No MIDI')
  await openPlayIn(page)
  await page.getByRole('button', { name: 'Start' }).click()
  await page
    .getByText('No Web MIDI here. Use Chrome or Edge, or the microphone.')
    .waitFor()
  await page.getByRole('button', { name: 'Close' }).click()
  await page.keyboard.press('n')
  await page.keyboard.press('g')
  assert.deepEqual(namesAndLengths(await savedScore(page, 'No MIDI'), 0), [
    ['G5', 'quarter'],
    ['', 'quarter'],
    ['', 'half'],
  ])
  assert.deepEqual(errors, [])
})

test('with no MIDI instrument connected, Start says so and can be pressed again', async () => {
  const { page, errors } = await openApp(() => {
    Object.defineProperty(navigator, 'requestMIDIAccess', {
      value: () => Promise.resolve({ inputs: new Map() }),
    })
  })
  await newRecorderScore(page, 'Unplugged')
  await openPlayIn(page)
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByText('No MIDI instrument is connected.').waitFor()
  assert.equal(
    await page.getByRole('button', { name: 'Start' }).isEnabled(),
    true,
  )
  assert.deepEqual(errors, [])
})

test('a take whose sound never starts says so, and Start can be pressed again', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await page.addInitScript(breakableSound)
  await page.reload()
  await page.evaluate(() => {
    window.sound.breaksAll = true
    window.sound.breakAs('unanswering')
  })
  await newRecorderScore(page, 'Silent')
  await openPlayIn(page)
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByText('The sound didn’t start. Press Start again.').waitFor()
  assert.equal(
    await page.getByRole('button', { name: 'Start' }).isEnabled(),
    true,
  )
  assert.deepEqual(errors, [])
})

test('a take whose sound dies under it ends and says so, and the next one starts on another output', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await page.addInitScript(breakableSound)
  await page.reload()
  await newRecorderScore(page, 'Dies')
  await openPlayIn(page)
  const start = page.getByRole('button', { name: 'Start' })
  await start.click()
  await page.getByText('Counting in').waitFor()
  await page.evaluate(() => window.sound.breakAs('still'))
  await page.getByText('The sound stopped. What you played is kept.').waitFor()
  await start.click()
  await page.getByText('Counting in').waitFor()
  assert.equal(await page.evaluate(() => window.sound.opened), 2)
  assert.deepEqual(errors, [])
})

test('sound the browser refuses is no fault of a take that has no instrument', async () => {
  const { page, errors } = await openApp(() => {
    Object.defineProperty(navigator, 'requestMIDIAccess', {
      value: () => Promise.resolve({ inputs: new Map() }),
    })
    AudioContext.prototype.resume = () =>
      Promise.reject(new DOMException('No device', 'InvalidStateError'))
  })
  await newRecorderScore(page, 'Refused')
  await openPlayIn(page)
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByText('No MIDI instrument is connected.').waitFor()
  assert.deepEqual(errors, [])
})

test('playing in is found, started, and stopped with the keys alone', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await newRecorderScore(page, 'Keys')
  await page.keyboard.press('e')
  await page.keyboard.press('Control+k')
  await page.keyboard.type('play in')
  await page.keyboard.press('Enter')
  await page.getByRole('heading', { name: 'Play in' }).waitFor()
  const focused = () =>
    page.evaluate(() => document.activeElement?.textContent ?? '')
  assert.match(await focused(), /Every MIDI instrument/)
  // Tab goes through the panel's choices to its Start.
  for (let tabs = 0; tabs < 10 && (await focused()) !== 'Start'; tabs += 1) {
    await page.keyboard.press('Tab')
  }
  assert.equal(await focused(), 'Start')
  await page.keyboard.press('Enter')
  await page.getByText('Counting in').waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Start' }).waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('heading', { name: 'Play in' }).waitFor({
    state: 'hidden',
  })
  assert.deepEqual(errors, [])
})

// Stands a tone in for the microphone: an A, with the harmonics a real
// instrument has, sounding from the moment the microphone is opened.
function tonePlayingA5(): void {
  Object.defineProperty(MediaDevices.prototype, 'getUserMedia', {
    value: async () => {
      const room = new AudioContext()
      await room.resume()
      const tone = new OscillatorNode(room, {
        type: 'sawtooth',
        frequency: 880,
      })
      const quiet = new GainNode(room, { gain: 0.2 })
      const heard = new MediaStreamAudioDestinationNode(room)
      tone.connect(quiet).connect(heard)
      tone.start()
      return heard.stream
    },
  })
}

// Leaves the first asking for the microphone open until the page hears that
// the user refuses it, and every later one open for good.
function microphoneAskedTwice(): void {
  let isFirst = true
  Object.defineProperty(MediaDevices.prototype, 'getUserMedia', {
    value: () =>
      new Promise((_, reject) => {
        if (!isFirst) {
          document.body.dataset.microphone = 'asked for twice'
          return
        }
        isFirst = false
        window.addEventListener('user-refuses', () =>
          reject(new DOMException('Refused', 'NotAllowedError')),
        )
      }),
  })
}

test('a microphone refused after another start asked for it leaves the page recording for that one', async () => {
  const { page, errors } = await openApp(microphoneAskedTwice)
  await page.addInitScript(audioSession)
  await page.reload()
  await newRecorderScore(page, 'Asked twice')
  await openPlayIn(page)
  await page.getByLabel('From').selectOption('microphone')
  const start = page.getByRole('button', { name: 'Start', exact: true })
  const stop = page.getByRole('button', { name: 'Stop', exact: true })
  const session = () => page.evaluate(() => navigator.audioSession?.type)
  await start.click()
  await page.waitForFunction(
    () => navigator.audioSession?.type === 'play-and-record',
  )
  await stop.click()
  await start.click()
  await page.locator('body[data-microphone="asked for twice"]').waitFor()
  await page.evaluate(() => window.dispatchEvent(new Event('user-refuses')))
  await settled(page)
  assert.equal(await session(), 'play-and-record')
  assert.deepEqual(errors, [])
})

// Stands in for what draws the pages, which is done at once, and for what
// reads them, which has read one measure once the page is told that it is
// finished.
function readerThatFinishes(): void {
  window.Worker = class extends Worker {
    constructor() {
      super(URL.createObjectURL(new Blob([''])))
    }

    override postMessage(message: { kind?: 'draw' }) {
      const tell = (data: unknown) =>
        this.dispatchEvent(new MessageEvent('message', { data }))
      if (message.kind === 'draw') {
        tell({ kind: 'page', page: { lines: [] }, of: 1 })
        tell({ kind: 'finished' })
        return
      }
      tell({ kind: 'reading', piece: 0, page: 1, of: 1, staves: 0 })
      const musicXml =
        '<score-partwise><part-list><score-part id="P1">' +
        '<part-name>Piano</part-name></score-part></part-list><part id="P1">' +
        '<measure><attributes><divisions>1</divisions></attributes><note>' +
        '<rest/><duration>4</duration></note></measure></part>' +
        '</score-partwise>'
      window.addEventListener('finished', () => {
        tell({ kind: 'read', piece: 0, read: { musicXml, pages: [] } })
        tell({ kind: 'finished' })
      })
    }
  }
}

test('a reading cancelled while its score is being saved leaves none in the library', async () => {
  const { page, errors } = await openApp(readerThatFinishes)
  await page.getByRole('button', { name: 'Import PDF' }).click()
  await page.getByLabel('PDF or photos').setInputFiles({
    name: 'Unwanted.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF'),
  })
  await page.getByRole('button', { name: 'Read', exact: true }).click()
  await page.getByText('Reading page 1 of 1…').waitFor()
  const cancel = page.getByRole('button', { name: 'Cancel' })
  // The page is told, and Cancel pressed, before the browser has stored
  // anything.
  await cancel.evaluate(async (button) => {
    window.dispatchEvent(new Event('finished'))
    for (let turn = 0; turn < 20; turn += 1) await Promise.resolve()
    if (button instanceof HTMLElement) button.click()
  })
  // The score is stored whole before the page takes it out again.
  await scoreDeleted(page, 'Unwanted')
  await assert.rejects(savedScore(page, 'Unwanted'))
  assert.deepEqual(errors, [])
})

// The ways out of a take, each leaving the page where a take that went on
// would be seen.
const WAYS_OUT: [string, (page: Page) => Promise<void>][] = [
  ['Stop', (page) => page.getByRole('button', { name: 'Stop' }).click()],
  ['Escape', (page) => page.keyboard.press('Escape')],
  ['Close', (page) => page.getByRole('button', { name: 'Close' }).click()],
  [
    'leaving the score',
    async (page) => {
      await page.getByRole('link', { name: 'Back to the library' }).click()
      await page.getByRole('heading', { name: 'Gakufu' }).waitFor()
    },
  ],
]

for (const [way, leave] of WAYS_OUT) {
  test(`${way} while the browser asks for the microphone keeps the take from starting`, async () => {
    const { page, errors } = await openApp(microphoneByTheSpeakers)
    await newRecorderScore(page, 'Asked')
    await startFromMicrophone(page)
    await page.waitForFunction(() => window.standIn.asked.length === 1)
    await leave(page)
    await page.evaluate(() => window.standIn.allow())
    // The microphone that was given after all is let go.
    await page.waitForFunction(
      () => window.standIn.tracks[0]?.readyState === 'ended',
    )
    // By then a take that went on would have clicked, which it does first of
    // all, to measure the delay.
    await audioReaches(page, (await audioTime(page)) + 1)
    assert.equal(await page.evaluate(() => window.standIn.clicks.length), 0)
    assert.equal(await page.locator('.playhead').isVisible(), false)
    assert.deepEqual(errors, [])
  })

  test(`${way} while the delay is measured keeps the take from starting`, async () => {
    const { page, errors } = await openApp(microphoneByTheSpeakers)
    await newRecorderScore(page, 'Measured')
    await startFromMicrophone(page)
    await page.evaluate(() => window.standIn.allow())
    await page.getByText('Measuring the microphone’s delay').waitFor()
    await leave(page)
    const clicks = () => page.evaluate(() => window.standIn.clicks.length)
    const before = await clicks()
    // By then the measuring would have ended, and the count begun.
    await audioReaches(page, (await audioTime(page)) + 3.2)
    assert.equal(await clicks(), before)
    assert.equal(
      await page.evaluate(() => window.standIn.tracks[0]?.readyState),
      'ended',
    )
    assert.equal(await page.locator('.playhead').isVisible(), false)
    assert.deepEqual(errors, [])
  })
}

test('the delay is measured once for the speakers in use, and again for others', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await newRecorderScore(page, 'Delay')
  await page.evaluate(() => window.standIn.allow())
  await startFromMicrophone(page)
  const measuring = page.getByText('Measuring the microphone’s delay')
  await measuring.waitFor()
  await page.getByText('Counting in').waitFor()
  await page.getByRole('button', { name: 'Stop' }).click()
  await page.getByText('Delay measured').waitFor()

  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByText('Counting in').or(measuring).waitFor()
  assert.equal(await measuring.isVisible(), false)
  await page.getByRole('button', { name: 'Stop' }).click()

  await page.evaluate(() => {
    window.standIn.speakers = 'Headphones'
  })
  await page.getByRole('button', { name: 'Start' }).click()
  await measuring.waitFor()
  assert.deepEqual(errors, [])
})

test('a browser with an audio session is told the page records as well as plays while the microphone is open, and only then', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await page.addInitScript(audioSession)
  await page.reload()
  await page.getByRole('heading', { name: 'Gakufu' }).waitFor()
  await newRecorderScore(page, 'Session')
  await page.evaluate(() => window.standIn.allow())
  const session = () => page.evaluate(() => navigator.audioSession?.type)
  await startFromMicrophone(page)
  await page.getByText('Measuring the microphone’s delay').waitFor()
  assert.equal(await session(), 'play-and-record')
  await page.getByRole('button', { name: 'Stop' }).click()
  await page.getByRole('button', { name: 'Start' }).waitFor()
  assert.equal(await session(), 'playback')
  assert.deepEqual(errors, [])
})

test('a take from the microphone waits for an output that stands still as the microphone opens, and opens no other', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await page.addInitScript(breakableSound)
  await page.clock.install()
  await page.reload()
  await newRecorderScore(page, 'Waking')
  await startFromMicrophone(page)
  await page.waitForFunction(() => window.standIn.asked.length === 1)
  // The output has been on for long enough to be awake.
  await stopClockIn(page, 4000)
  const asked = await page.evaluate(() => window.sound.asked)
  await page.evaluate(() => {
    window.sound.breakAs('still')
    window.standIn.allow()
  })
  await page.waitForFunction((n) => window.sound.asked > n, asked)
  await page.clock.runFor(1500)
  await page.evaluate(() => window.sound.giveBack())
  await page.clock.resume()
  await page.getByText('Counting in').waitFor()
  assert.equal(await page.evaluate(() => window.sound.opened), 1)
  assert.deepEqual(errors, [])
})

test('a microphone that is unplugged ends the take and says so', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await newRecorderScore(page, 'Unplugged microphone')
  await page.evaluate(() => window.standIn.allow())
  await startFromMicrophone(page)
  await page.getByText('Counting in').waitFor()
  await page.evaluate(() =>
    window.standIn.tracks[0]?.dispatchEvent(new Event('ended')),
  )
  await page.getByText('Microphone disconnected').waitFor()
  await page.getByRole('button', { name: 'Start' }).waitFor()
  assert.deepEqual(errors, [])
})

for (const [name, message] of [
  ['NotAllowedError', 'The browser didn’t allow it.'],
  ['NotReadableError', 'Microphone busy'],
  ['NotFoundError', 'No microphone was found.'],
] as const) {
  test(`a microphone refused with ${name} is told in its own words`, async () => {
    const { page, errors } = await openApp()
    await page.evaluate((refusal) => {
      Object.defineProperty(MediaDevices.prototype, 'getUserMedia', {
        value: () => Promise.reject(new DOMException('', refusal)),
      })
    }, name)
    await newRecorderScore(page, 'Refused')
    await startFromMicrophone(page)
    await page.getByText(message).waitFor()
    await page.getByRole('button', { name: 'Start' }).waitFor()
    assert.deepEqual(errors, [])
  })
}

test('a part of the app that fails to load is told as that, and the microphone is let go', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await newRecorderScore(page, 'Not loaded')
  await page.evaluate(() => {
    AudioWorklet.prototype.addModule = () =>
      Promise.reject(new DOMException('', 'AbortError'))
    window.standIn.allow()
  })
  await startFromMicrophone(page)
  await page.getByText('The listener didn’t load').waitFor()
  assert.equal(
    await page.evaluate(() => window.standIn.tracks[0]?.readyState),
    'ended',
  )
  assert.deepEqual(errors, [])
})

test('a line played into the microphone is written at its pitches, a note tongued again as another', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await newRecorderScore(page, 'Played')
  await page.evaluate(() => window.standIn.allow())
  await openPlayIn(page)
  await page.getByLabel('From').selectOption('microphone')
  await page.getByLabel('Tempo, in beats a minute').fill('120')
  await page.getByRole('button', { name: 'Start' }).click()
  // Four clicks measure the delay, and the fifth starts the count.
  await page.waitForFunction(() => window.standIn.clicks.length >= 5)
  const downbeat = await page.evaluate(() => {
    const { clicks, play } = window.standIn
    const first = (clicks[4]?.time ?? 0) + 2
    // G5, then A5 twice with no gap between.
    play(784, first, first + 0.5)
    play(880, first + 0.5, first + 1)
    play(880, first + 1, first + 1.9)
    return first
  })
  await page.locator('.playhead').waitFor()
  // The line is over, and heard, half a second after its last note.
  await audioReaches(page, downbeat + 2.4)
  await page.getByRole('button', { name: 'Stop' }).click()
  await page.getByRole('button', { name: 'Start' }).waitFor()
  assert.deepEqual(namesAndLengths(await savedScore(page, 'Played'), 0), [
    ['G5', 'quarter'],
    ['A5', 'quarter'],
    ['A5', 'half'],
  ])
  assert.deepEqual(errors, [])
})

// Starts a recorded take at 120 on both staves of a piano, with the click
// silent after the count, and plays two measures into the microphone:
// C4 and E4 together, G4, A4, then D4 and F4 together, and B3. Gives the
// time of their first beat on the page's audio clock; they last 4 seconds.
async function recordTwoMeasures(page: Page): Promise<number> {
  await page.evaluate(() => window.standIn.allow())
  await openPlayIn(page)
  await page.getByLabel('From').selectOption('recording')
  await page.getByLabel('Tempo, in beats a minute').fill('120')
  await page.getByText('Click after the count').click()
  await page.getByText('Both, split at middle C').click()
  await page.getByRole('button', { name: 'Start' }).click()
  // Four clicks measure the delay, and the fifth starts the count.
  await page.waitForFunction(() => window.standIn.clicks.length >= 5)
  const downbeat = await page.evaluate(() => {
    const { clicks, strike } = window.standIn
    const first = (clicks[4]?.time ?? 0) + 2
    const notes = [
      [261.63, 0, 1],
      [329.63, 0, 1],
      [392, 1, 1.5],
      [440, 1.5, 2],
      [293.66, 2, 3],
      [349.23, 2, 3],
      [246.94, 3, 4],
    ] as const
    for (const [hertz, from, to] of notes) {
      strike(hertz, first + from, first + to - 0.04)
    }
    return first
  })
  await page.getByText('Recording. Stop').waitFor()
  return downbeat
}

// The two measures it plays, as they are written.
const TWO_MEASURES = [
  [
    [
      ['C4+E4', 'half'],
      ['G4', 'quarter'],
      ['A4', 'quarter'],
    ],
    [
      ['D4+F4', 'half'],
      ['', 'half'],
    ],
  ],
  [
    EMPTY_MEASURE,
    [
      ['', 'half'],
      ['B3', 'half'],
    ],
  ],
]

test('a passage recorded from the microphone is written with its chords on both staves, as one step for Undo', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await newPianoScore(page, 'Recorded')
  const downbeat = await recordTwoMeasures(page)
  // The two measures are over, and heard.
  await audioReaches(page, downbeat + 4.3)
  await page.getByRole('button', { name: 'Stop' }).click()
  await page.getByRole('button', { name: 'Start' }).waitFor()
  assert.deepEqual(
    staffMeasures(await savedScore(page, 'Recorded')),
    TWO_MEASURES,
  )
  assert.equal(
    await page.evaluate(() => window.standIn.tracks[0]?.readyState),
    'ended',
  )
  await page.keyboard.press('Control+z')
  assert.deepEqual(staffMeasures(await savedScore(page, 'Recorded')), [
    [EMPTY_MEASURE, EMPTY_MEASURE],
    [EMPTY_MEASURE, EMPTY_MEASURE],
  ])
  assert.deepEqual(errors, [])
})

test('opening Options and Transpose while a take is recorded leaves it going, and Escape then ends and writes it', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await page.setViewportSize({ width: 1440, height: 900 })
  await newPianoScore(page, 'Kept on')
  const downbeat = await recordTwoMeasures(page)
  for (const name of ['Transpose', 'Options']) {
    await openFrom(page, name)
    assert.equal(await page.getByText('Recording. Stop').isVisible(), true)
  }
  // The two measures are over, and heard.
  await audioReaches(page, downbeat + 4.3)
  await page.keyboard.press('Escape')
  await takeIsOver(page)
  assert.deepEqual(
    staffMeasures(await savedScore(page, 'Kept on')),
    TWO_MEASURES,
  )
  assert.deepEqual(errors, [])
})

test('closing the panel while a take is recorded ends it and writes it', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await newPianoScore(page, 'Closed')
  const downbeat = await recordTwoMeasures(page)
  // The two measures are over, and heard.
  await audioReaches(page, downbeat + 4.3)
  await page.getByRole('button', { name: 'Close' }).click()
  await takeIsOver(page)
  assert.deepEqual(
    staffMeasures(await savedScore(page, 'Closed')),
    TWO_MEASURES,
  )
  assert.equal(
    await page.evaluate(() => window.standIn.tracks[0]?.readyState),
    'ended',
  )
  assert.deepEqual(errors, [])
})

test('while a recorded take is written down, only Cancel is there to drop it: Escape, other popovers, and closing the panel let it finish', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await page.setViewportSize({ width: 1440, height: 900 })
  await newPianoScore(page, 'Finished')
  const downbeat = await recordTwoMeasures(page)
  await page.evaluate(() => {
    window.standIn.holdsTranscribing = true
  })
  // The two measures are over, and heard.
  await audioReaches(page, downbeat + 4.3)
  // The first Escape ends the recording.
  await page.keyboard.press('Escape')
  const writing = page.getByText('Writing it down. Cancel drops it.')
  await writing.waitFor()
  await page.getByRole('progressbar').waitFor()
  assert.equal(await page.getByRole('button', { name: 'Stop' }).count(), 0)
  for (const name of ['Transpose', 'Options']) {
    await openFrom(page, name)
    assert.equal(await writing.isVisible(), true)
  }
  // The next closes Options, and one more has nothing to do.
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  assert.equal(await writing.isVisible(), true)
  await page
    .getByRole('dialog', { name: 'Play in' })
    .getByRole('button', { name: 'Close' })
    .click()

  // The score waits for it, and an edit is told what for.
  await page.getByRole('button', { name: 'Add a measure after' }).click()
  const reason = page
    .locator('.status')
    .getByText('Cancel in “Play in” drops it.')
  await reason.waitFor()
  await page.evaluate(() => window.standIn.transcribe())
  await takeIsOver(page)
  await reason.waitFor({ state: 'hidden' })
  assert.deepEqual(
    staffMeasures(await savedScore(page, 'Finished')),
    TWO_MEASURES,
  )
  assert.deepEqual(errors, [])
})

test('a recording in which nothing is heard is told of on the status line when the panel is closed', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await newPianoScore(page, 'Silent')
  await page.evaluate(() => window.standIn.allow())
  await openPlayIn(page)
  await page.getByLabel('From').selectOption('recording')
  await page.getByText('Click after the count').click()
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByText('Recording. Stop').waitFor()
  await page.getByRole('button', { name: 'Close' }).click()
  await page.locator('.status').getByText('No notes heard').waitFor()
  assert.deepEqual(errors, [])
})

test('a microphone unplugged while its delay is measured for a recorded take is told of as that', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await newPianoScore(page, 'Unplugged')
  await page.evaluate(() => window.standIn.allow())
  await openPlayIn(page)
  await page.getByLabel('From').selectOption('recording')
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByText('Measuring the microphone’s delay').waitFor()
  await page.evaluate(() =>
    window.standIn.tracks[0]?.dispatchEvent(new Event('ended')),
  )
  await page.getByRole('button', { name: 'Start' }).waitFor()
  await page.getByText('Microphone disconnected').waitFor()
  assert.deepEqual(errors, [])
})

// The ways to drop a recorded take, each leaving the page where a take
// that went on would be seen.
const WAYS_TO_DROP = WAYS_OUT.filter(
  ([way]) => way === 'leaving the score',
).concat([
  ['Cancel', (page) => page.getByRole('button', { name: 'Cancel' }).click()],
])

for (const [way, leave] of WAYS_TO_DROP) {
  test(`${way} while a take is recorded drops it: nothing is written, and the microphone is let go`, async () => {
    const { page, errors } = await openApp(microphoneByTheSpeakers)
    await newPianoScore(page, 'Dropped')
    const downbeat = await recordTwoMeasures(page)
    await audioReaches(page, downbeat + 1)
    await leave(page)
    // By then the recording would have been written.
    await audioReaches(page, (await audioTime(page)) + 1.5)
    assert.equal(
      await page.evaluate(() => window.standIn.tracks[0]?.readyState),
      'ended',
    )
    assert.equal(await page.locator('.playhead').isVisible(), false)
    assert.deepEqual(
      staffMeasures(await savedScore(page, 'Dropped')),
      EMPTY_STAVES,
    )
    assert.deepEqual(errors, [])
  })

  test(`${way} while a recorded take is written down drops it and ends the worker that heard it`, async () => {
    const { page, errors } = await openApp(microphoneByTheSpeakers)
    await newPianoScore(page, 'Dropped')
    const downbeat = await recordTwoMeasures(page)
    await page.evaluate(() => {
      window.standIn.holdsTranscribing = true
    })
    await audioReaches(page, downbeat + 1)
    await page.getByRole('button', { name: 'Stop' }).click()
    await page.getByText('Writing it down').waitFor()
    assert.equal(
      await page.evaluate(() => window.standIn.tracks[0]?.readyState),
      'ended',
    )
    const [worker] = page.workers()
    assert.ok(worker)
    await Promise.all([worker.waitForEvent('close'), leave(page)])
    assert.deepEqual(
      staffMeasures(await savedScore(page, 'Dropped')),
      EMPTY_STAVES,
    )
    assert.deepEqual(errors, [])
  })
}

test('the panel says what a recorded take is for, what to expect of it, and where the recording goes', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await newPianoScore(page, 'Words')
  await openPlayIn(page)
  await page.getByLabel('From').selectOption({
    label: 'Microphone, chords (slower)',
  })
  for (const words of [
    'Play to the click, with headphones on. Expect mistakes.',
    'Nothing recorded leaves this page.',
  ]) {
    await page.locator('#play-in').getByText(words).waitFor()
  }
  await page.getByRole('button', { name: 'Help: Playing in' }).click()
  for (const words of [
    'Chords: for chords and two hands, on a piano or a guitar.',
    'about one note in ten is missing, and one in thirteen was never played',
    'A measure with a note it was unsure of is listed to check until you change it or pass it as right.',
    'Slow, steady playing to the click reads best.',
    'Wear headphones for the click, or turn it off after the count',
    'The first time, about 1 MB is fetched for chords, then kept for use with no network.',
    'Nothing recorded leaves this page, and the recording is dropped once its notes are written.',
  ]) {
    await page.locator('#help').getByText(words).waitFor()
  }
  // Escape closes Help, and leaves the panel it stands over.
  await page.keyboard.press('Escape')
  await page.locator('#help').waitFor({ state: 'hidden' })
  assert.equal(await page.locator('#play-in').isVisible(), true)
  // Choosing it asks the browser for nothing, and starts no transcriber.
  assert.deepEqual(await page.evaluate(() => window.standIn.asked), [])
  assert.deepEqual(errors, [])
})

test('a measure a take was unsure of is tinted until it is changed, or passed as right', async () => {
  const take = {
    notes: [
      { midi: 72, start: 0, end: 2 },
      { midi: 74, start: 2, end: 4, isUnsure: true },
      { midi: 76, start: 4, end: 6, isUnsure: true },
    ],
    tempo: 120,
    grid: 'eighth' as const,
  }
  const blank = newScore({
    id: 'unsure',
    title: 'Unsure',
    instrument: 'recorder',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 3,
  })
  const first = { part: 0, staff: 0, measure: 0, voice: 0 }
  const { page, errors } = await openApp()
  await page.locator('input[type=file]').setInputFiles({
    name: 'Unsure.gakufu',
    mimeType: 'application/json',
    buffer: Buffer.from(scoreToFile(writeTake(blank, take, first))),
  })
  await page.locator('.systems svg').first().waitFor()
  const tinted = page.locator('.overlay .unsure')
  assert.equal(await tinted.count(), 2)

  // The next problem is the second measure, whose note is moved up a step.
  await page.keyboard.press('e')
  await page.keyboard.press('F8')
  await page.keyboard.press('ArrowUp')
  assert.equal(await tinted.count(), 1)
  await page.keyboard.press('Control+z')
  assert.equal(await tinted.count(), 2)

  // Passed as right, it is the third measure's turn, and then none's.
  await page.keyboard.press('Enter')
  assert.equal(await tinted.count(), 1)
  await page.keyboard.press('Enter')
  assert.equal(await tinted.count(), 0)
  assert.deepEqual(errors, [])
})

test("with a sound that drowns the delay's clicks, the take says so and goes on", async () => {
  const { page, errors } = await openApp(tonePlayingA5)
  await newRecorderScore(page, 'Drowned')
  await startFromMicrophone(page)
  await page.getByText('Measuring the microphone’s delay').waitFor()
  // A steady tone drowns the test's clicks, as headphones would.
  await page.getByText('Clicks not heard').waitFor()
  await page.locator('.playhead').waitFor()
  assert.deepEqual(errors, [])
})
