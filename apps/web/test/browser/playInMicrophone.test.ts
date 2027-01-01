// Playing into a score from a microphone, and by the keys alone.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { newScore, scoreToFile, writeTake } from '@gakufu/core'
import { libraryListed } from './app.ts'
import { savedScore } from './savedScore.ts'
import {
  EMPTY_MEASURE,
  EMPTY_STAVES,
  audioSession,
  microphoneByTheSpeakers,
  newPianoScore,
  newRecorderScore,
  openApp,
  openOptions,
  openPlayIn,
  settled,
  staffMeasures,
  startFromMicrophone,
  stopClockIn,
} from './editorPage.ts'
import { breakableSound } from './breakableSound.ts'
import { midiKeyboard } from './midiKeyboard.ts'
import {
  TWO_MEASURES,
  WAYS_OUT,
  WAYS_TO_LEAVE,
  audioReaches,
  audioTime,
  microphoneAskedTwice,
  namesAndLengths,
  openTranspose,
  press,
  putInScore,
  putOnBothStaves,
  recordTwoMeasures,
  step,
  tonePlayingA5,
} from './playInPage.ts'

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
  await page.getByText('Count-in and delay').click()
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
  await libraryListed(page)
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
  await press(page, 'Stop')
  await putInScore(page)
  assert.deepEqual(namesAndLengths(await savedScore(page, 'Played'), 0), [
    ['G5', 'quarter'],
    ['A5', 'quarter'],
    ['A5', 'half'],
  ])
  assert.deepEqual(errors, [])
})

test('a passage recorded from the microphone is written with its chords on both staves, as one step for Undo', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await newPianoScore(page, 'Recorded')
  const downbeat = await recordTwoMeasures(page)
  // The two measures are over, and heard.
  await audioReaches(page, downbeat + 4.3)
  await press(page, 'Stop')
  await putOnBothStaves(page)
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

test('opening Options and Transpose while a take is recorded leaves it going, and Escape then ends it', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await page.setViewportSize({ width: 1440, height: 900 })
  await newPianoScore(page, 'Kept on')
  const downbeat = await recordTwoMeasures(page)
  for (const open of [openTranspose, openOptions]) {
    await open(page)
    assert.equal(
      await page
        .getByRole('dialog', { name: 'Play in' })
        .getByText('Playing in. Stop')
        .isVisible(),
      true,
    )
  }
  // The two measures are over, and heard.
  await audioReaches(page, downbeat + 4.3)
  await page.keyboard.press('Escape')
  await putOnBothStaves(page)
  assert.deepEqual(
    staffMeasures(await savedScore(page, 'Kept on')),
    TWO_MEASURES,
  )
  assert.deepEqual(errors, [])
})

test('closing the panel while a take is recorded goes on to put it right', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await newPianoScore(page, 'Closed')
  const downbeat = await recordTwoMeasures(page)
  // The two measures are over, and heard.
  await audioReaches(page, downbeat + 4.3)
  await press(page, 'Close')
  await putOnBothStaves(page)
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

test('chords played for a piano’s score as a whistle are offered as the piano’s, and heard again as that', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await newPianoScore(page, 'Mistaken')
  await page.evaluate(() => window.standIn.allow())
  await openPlayIn(page)
  await page.getByLabel('From').selectOption('voice')
  await page.getByText('None', { exact: true }).click()
  await press(page, 'Start')
  await page.getByRole('dialog').getByText('Playing in. Stop').waitFor()
  const from = (await audioTime(page)) + 0.2
  await page.evaluate((start) => {
    for (const hertz of [261.63, 329.63, 392]) {
      window.standIn.strike(hertz, start, start + 0.9)
      window.standIn.strike(hertz, start + 1, start + 1.9)
    }
  }, from)
  await audioReaches(page, from + 2.1)
  await press(page, 'Stop')
  const offer = page.getByRole('group', { name: 'Hear it again' })
  await offer.waitFor()
  assert.deepEqual(await offer.getByRole('button').allTextContents(), ['Piano'])
  await offer.getByRole('button').click()
  await page.getByRole('status').getByText('6 notes').waitFor()
  assert.deepEqual(errors, [])
})

test('a take in which nothing is heard says so, and has nothing to put in the score', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await newRecorderScore(page, 'Silent')
  await page.evaluate(() => window.standIn.allow())
  await openPlayIn(page)
  await page.getByLabel('From').selectOption('microphone')
  await page.getByText('Only to count in').click()
  await press(page, 'Start')
  await page.getByRole('dialog').getByText('Playing in. Stop').waitFor()
  await audioReaches(page, (await audioTime(page)) + 0.5)
  await press(page, 'Stop')
  await page.getByText('No notes heard. Add them, or record again.').waitFor()
  assert.equal(await step(page, 'Score').isDisabled(), true)
  assert.deepEqual(errors, [])
})

test('a microphone unplugged while its delay is measured for a take with chords is told of as that', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await newPianoScore(page, 'Unplugged')
  await page.evaluate(() => window.standIn.allow())
  await openPlayIn(page)
  await page.getByLabel('From').selectOption('microphone')
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByText('Measuring the microphone’s delay').waitFor()
  await page.evaluate(() =>
    window.standIn.tracks[0]?.dispatchEvent(new Event('ended')),
  )
  await page.getByRole('button', { name: 'Start' }).waitFor()
  await page.getByText('Microphone disconnected').waitFor()
  assert.deepEqual(errors, [])
})

for (const [way, leave] of WAYS_TO_LEAVE) {
  test(`${way} writes nothing, and the take is among those of Record`, async () => {
    const { page, errors } = await openApp(microphoneByTheSpeakers)
    await newPianoScore(page, 'Left')
    const downbeat = await recordTwoMeasures(page)
    await audioReaches(page, downbeat + 1.2)
    await leave(page)
    await page.waitForFunction(
      () => window.standIn.tracks[0]?.readyState === 'ended',
    )
    assert.equal(await page.locator('.playhead').isVisible(), false)
    assert.deepEqual(
      staffMeasures(await savedScore(page, 'Left')),
      EMPTY_STAVES,
    )
    await page.evaluate(() => {
      location.hash = '#/tools/record'
    })
    await page.getByRole('main').getByText('Left', { exact: true }).click()
    await page.locator('.timeline').waitFor()
    await page
      .getByRole('status')
      .getByText(/^[1-9] notes$/)
      .waitFor()
    assert.deepEqual(errors, [])
  })
}

test('the panel says what the microphone hears, and that nothing of it leaves the device', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await newPianoScore(page, 'Words')
  await openPlayIn(page)
  await page.getByLabel('From').selectOption({ label: 'Microphone: Piano' })
  for (const words of [
    'Wear headphones, so the click isn’t recorded.',
    'Takes stay on this device, in “Record”.',
  ]) {
    await page.locator('#play-in').getByText(words).waitFor()
  }
  // Choosing it asks the browser for nothing.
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
