// Playing into a score from a MIDI instrument, a take whose sound fails,
// and the other way to read a PDF that Import PDF offers.

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { address } from './app.ts'
import { savedScore } from './savedScore.ts'
import {
  ANOTHER_WAY,
  chooseInWindow,
  newPianoScore,
  newRecorderScore,
  openApp,
  openPanel,
  openOptions,
  openPlayIn,
  openSample,
  playAt,
  staffMeasures,
} from './editorPage.ts'
import { breakableSound } from './breakableSound.ts'
import { midiKeyboard } from './midiKeyboard.ts'
import {
  KEYS,
  audioReaches,
  audioTime,
  goToScore,
  isPressed,
  namesAndLengths,
  openTranspose,
  playTwoHands,
  press,
  putInScore,
  step,
} from './playInPage.ts'

test('importing a PDF offers the scripts as another way, and asks for a service only when unfolded', async () => {
  const { page, errors } = await openApp()
  await page.getByRole('button', { name: 'Import', exact: true }).click()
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
  await openPanel(page, 'Play in')
  await page.getByRole('button', { name: 'Start' }).waitFor()
  await page.getByRole('button', { name: 'Close' }).click()
  // The score is its own again: a typed note is written.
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
  await page.keyboard.press('g')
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
  await press(page, 'Stop')
  // The score is as it was until the take is put in it.
  await goToScore(page)
  assert.equal(await step(page, 'Beat').count(), 0)
  assert.deepEqual(namesAndLengths(await savedScore(page, 'Take'), 0), [
    ['', 'whole'],
  ])
  await putInScore(page)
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
  await putInScore(page)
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
  const downbeat = await page.evaluate(({ on, off, g5, a5 }) => {
    const { clicks, send, unplug } = window.standIn
    const downbeat = (clicks[0]?.time ?? 0) + 1
    send([on, g5, 90], downbeat)
    unplug('Spare One')
    send([off, g5, 0], downbeat + 0.25)
    send([on, a5, 90], downbeat + 0.25)
    send([off, a5, 0], downbeat + 0.5)
    return downbeat
  }, KEYS)
  await audioReaches(page, downbeat + 0.6)
  assert.equal(
    await page.getByRole('dialog').getByText('Playing in. Stop').isVisible(),
    true,
  )
  await page.evaluate(() => window.standIn.unplug())
  await page.getByText('MIDI instrument disconnected').waitFor()
  await putInScore(page)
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
  await page.setViewportSize({ width: 1440, height: 900 })
  await newRecorderScore(page, 'Held')
  await openPlayIn(page)
  await page.getByRole('button', { name: 'Fingering' }).click()
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByRole('dialog').getByText('Playing in. Stop').waitFor()
  await chooseInWindow(page, 'Look up a chord')
  const lookUp = page.locator('#look-up')
  await lookUp
    .getByRole('combobox', { name: 'Instruments' })
    .selectOption('Recorder + Piano')
  await lookUp.getByLabel('Name of the chord').fill('C')
  await page
    .getByRole('button', { name: /^Insert C/ })
    .first()
    .click()
  const reason = page.locator('.status').getByText('Playing in. Stop or Esc')
  await reason.waitFor()
  // By then the panel has been told several times how far the take is.
  await audioReaches(page, (await audioTime(page)) + 0.9)
  assert.equal(await reason.isVisible(), true)
  await lookUp.getByRole('button', { name: 'Close' }).click()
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
  for (const open of [openTranspose, openOptions]) {
    await open(page)
    assert.equal(await stop.isVisible(), true)
  }
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Start' }).waitFor()
  assert.deepEqual(errors, [])
})

test('a take leaves the playback at the speed its slider shows', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await newRecorderScore(page, 'Slow')
  for (const key of ['g', 'a', 'b', 'a']) await page.keyboard.press(key)
  await page.keyboard.press('Escape')
  await playAt(page, '0.5')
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

test('a MIDI take on a piano part goes to the selected staff, or to both when asked, which is kept for the next score', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await newPianoScore(page, 'Hands')
  const firstNotes = async () =>
    staffMeasures(await savedScore(page, 'Hands'))?.map(
      ([measure]) => measure?.[0]?.[0],
    )
  await openPlayIn(page)
  await playTwoHands(page)
  assert.equal(await isPressed(page, 'This staff'), 'true')
  await putInScore(page)
  assert.deepEqual(await firstNotes(), ['C3+C5', ''])
  await page.keyboard.press('Control+z')
  await openPanel(page, 'Play in')
  await playTwoHands(page)
  await press(page, 'Both, split at middle C')
  await putInScore(page)
  assert.deepEqual(await firstNotes(), ['C5', 'C3'])

  await page.reload()
  await page.locator('.systems svg').first().waitFor()
  await openPlayIn(page)
  await playTwoHands(page)
  assert.equal(await isPressed(page, 'Both, split at middle C'), 'true')
  assert.deepEqual(errors, [])
})

test('with measures selected on both staves, a take goes to both unless told otherwise', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  await page.keyboard.press('m')
  await page.keyboard.press('m')
  await openPanel(page, 'Play in')
  await playTwoHands(page)
  assert.equal(await isPressed(page, 'Both, split at middle C'), 'true')
  assert.deepEqual(errors, [])
})

test('what a take writes over is shown before it is written, and is there again with one Undo', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await newRecorderScore(page, 'Over')
  for (const key of ['g', 'a', 'b', 'a']) await page.keyboard.press(key)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Home')
  const before = namesAndLengths(await savedScore(page, 'Over'), 0)
  await openPlayIn(page)
  await playTwoHands(page)
  const now = page.getByRole('img', { name: 'Now' })
  await now.locator('.vf-notehead').nth(3).waitFor()
  await page
    .getByRole('img', { name: 'With the take' })
    .locator('.vf-notehead')
    .first()
    .waitFor()
  await page.getByText('Goes in measure 1.').waitFor()
  await page.getByText('Replaces the music in measure 1.').waitFor()
  await putInScore(page)
  assert.notDeepEqual(
    namesAndLengths(await savedScore(page, 'Over'), 0),
    before,
  )
  await page.keyboard.press('Control+z')
  assert.deepEqual(namesAndLengths(await savedScore(page, 'Over'), 0), before)
  assert.deepEqual(errors, [])
})

test('a note that is put right is written as it was put right', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await newPianoScore(page, 'Put right')
  await openPlayIn(page)
  await playTwoHands(page)
  await step(page, 'Notes').click()
  // The first of the two goes up from C3 to D3.
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowUp')
  await page.getByRole('status').getByText('D3,').waitFor()
  await putInScore(page)
  const [upper] = staffMeasures(await savedScore(page, 'Put right')) ?? []
  assert.equal(upper?.[0]?.[0]?.[0], 'D3+C5')
  assert.deepEqual(errors, [])
})

test('a take that another tab takes over is closed over the score, and can be taken back', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await newPianoScore(page, 'Two tabs')
  await openPlayIn(page)
  await playTwoHands(page)
  const other = await page.context().newPage()
  await other.goto(`${address}#/tools/record`)
  await other.getByRole('main').getByText('Two tabs', { exact: true }).click()
  await press(other, 'Open it here')
  // One of its two notes goes there.
  await other.getByRole('status').getByText('2 notes').waitFor()
  await other.keyboard.press('ArrowRight')
  await other.keyboard.press('Delete')
  await other.getByRole('status').getByText('1 note').waitFor()

  await page
    .getByRole('alert')
    .getByText('This take is open in another tab.')
    .waitFor()
  await press(page, 'Open it here')
  await putInScore(page)
  const [upper] = staffMeasures(await savedScore(page, 'Two tabs')) ?? []
  assert.equal(upper?.[0]?.[0]?.[0], 'C5')
  assert.deepEqual(errors, [])
})

test('a take played freely is given its beats, near the tempo of the score', async () => {
  const { page, errors } = await openApp(midiKeyboard)
  await newRecorderScore(page, 'Free')
  await openPlayIn(page)
  await page.getByText('None', { exact: true }).click()
  assert.equal(await page.getByLabel('Tempo').isVisible(), false)
  await press(page, 'Start')
  await page.getByRole('dialog').getByText('Playing in. Stop').waitFor()
  const from = (await audioTime(page)) + 0.3
  // Half notes at the score's 120, one a second.
  await page.evaluate(
    ({ first, on, off, g5, a5, b5, c6 }) => {
      for (const [index, key] of [g5, a5, b5, c6].entries()) {
        window.standIn.send([on, key, 90], first + index)
        window.standIn.send([off, key, 0], first + index + 0.95)
      }
    },
    { first: from, ...KEYS },
  )
  await audioReaches(page, from + 4)
  assert.equal(await page.evaluate(() => window.standIn.clicks.length), 0)
  await press(page, 'Stop')
  await page.locator('.timeline').waitFor()
  await press(page, 'Next')
  await page.getByText('120 beats a minute').waitFor()
  await press(page, 'Next')
  await press(page, 'Put in score')
  await page.locator('.tools-screen').waitFor({ state: 'detached' })
  const score = await savedScore(page, 'Free')
  assert.deepEqual(namesAndLengths(score, 0), [
    ['G5', 'half'],
    ['A5', 'half'],
  ])
  assert.deepEqual(namesAndLengths(score, 1), [
    ['B5', 'half'],
    ['C6', 'half'],
  ])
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
  await page.getByText('The sound didn’t start. Try again.').waitFor()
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
