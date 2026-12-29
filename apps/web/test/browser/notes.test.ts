// Changing notes with keys and with the mouse, the menus, and Help.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { odeToJoy, scoreToFile, type Score } from '@gakufu/core'
import type { Page } from 'playwright'
import { accompaniment } from '../../../../packages/core/test/accompaniment.ts'
import type { Command, Place } from '../../src/command.ts'
import { COMMANDS } from '../../src/commands.ts'
import { MODE_WORD, type ModeName } from '../../src/editor.ts'
import { commandOn, isOffered, keysOf, type Where } from '../../src/lookup.ts'
import { address, newContext } from './app.ts'
import { FOUR_LINES, FOUR_TO_CHECK } from './fourToCheck.ts'
import { savedScore } from './savedScore.ts'
import {
  EMPTY_STAVES,
  type PianoNote,
  firstLine,
  firstVoice,
  linkTo,
  melodyIn,
  microphoneByTheSpeakers,
  newPianoScore,
  newRecorderScore,
  openApp,
  openFrom,
  openLink,
  openSample,
  openVersesAsText,
  pianoNotes,
  staffMeasures,
  startFromMicrophone,
  takeIsOver,
  versesBox,
} from './editorPage.ts'

// Notes each piano note the page makes, and its end again when it is cut off.
function pianoNoted(): void {
  const made: PianoNote[] = []
  window.pianoNotes = made
  const byString = new WeakMap<AudioScheduledSourceNode, PianoNote>()
  const start = OscillatorNode.prototype.start
  OscillatorNode.prototype.start = function startNoted(when = 0) {
    // A piano's string is its one triangle wave.
    if (this.type === 'triangle') {
      const note = { hertz: this.frequency.value, start: when, end: Infinity }
      byString.set(this, note)
      made.push(note)
    }
    start.call(this, when)
  }
  const stop = OscillatorNode.prototype.stop
  OscillatorNode.prototype.stop = function stopNoted(when = 0) {
    const note = byString.get(this)
    if (note) note.end = when
    stop.call(this, when)
  }
}

// Opens the accompaniment from a file, ready to edit, with the first rest
// of its right hand selected.
async function openAccompaniment(page: Page): Promise<void> {
  await page.locator('input[type=file]').setInputFiles({
    name: 'Accompaniment.gakufu',
    mimeType: 'application/json',
    buffer: Buffer.from(scoreToFile(accompaniment())),
  })
  await page.locator('.systems svg').first().waitFor()
  await page.keyboard.press('e')
}

// Each voice of a measure of a staff of the saved accompaniment, as
// 'r:quarter C3+E3+G3:half', with a rest that is not printed in
// parentheses.
async function savedVoices(
  page: Page,
  staff: number,
  measure: number,
): Promise<string[]> {
  const score = await savedScore(page, 'Accompaniment')
  const voices = score.parts[0]?.staves[staff]?.measures[measure]?.voices ?? []
  return voices.map(({ events }) =>
    events
      .map((event) => {
        const names =
          event.notes.map((n) => `${n.step}${n.octave}`).join('+') || 'r'
        const { base, dots } = event.duration
        const one = `${names}:${base}${'.'.repeat(dots)}`
        return event.hidden ? `(${one})` : one
      })
      .join(' '),
  )
}

test('Delete held down takes the selected rest out and nothing after it', async () => {
  const { page, errors } = await openApp()
  await openAccompaniment(page)
  for (const key of ['j', 'l']) await page.keyboard.press(key)
  // Pressed again without being let go, a key repeats.
  for (let press = 0; press < 5; press += 1) await page.keyboard.down('Delete')
  await page.keyboard.up('Delete')
  assert.deepEqual(await savedVoices(page, 1, 0), [
    'C1:half G1:quarter r:quarter',
  ])
  assert.equal(
    await page.locator('.status .notice').textContent(),
    'The note lasts through the rest now.',
  )
  assert.deepEqual(errors, [])
})

test('Shift+M makes one voice of two, from the command list too, a deleted rest of a second voice is no longer drawn, and Ctrl+A takes Shift+R and Shift+X to the whole score', async () => {
  const { page, errors } = await openApp()
  await openAccompaniment(page)
  await page.keyboard.press('Control+k')
  await page
    .getByRole('combobox', { name: 'Search commands' })
    .fill('make this staff one voice')
  await page.keyboard.press('Enter')
  assert.deepEqual(await savedVoices(page, 0, 0), [
    'r:quarter C3+E3+G3:quarter r:quarter E3+G3+C4:quarter',
  ])
  await page.keyboard.press('Shift+M')
  assert.equal(
    await page.locator('.status .notice').textContent(),
    'The staff has one voice here already.',
  )

  await page.keyboard.press('$')
  for (let back = 0; back < 5; back += 1) await page.keyboard.press('[')
  await page.keyboard.press('Control+Alt+2')
  const quarterRests = () =>
    page
      .locator('.systems svg text')
      .evaluateAll(
        (all) =>
          all.filter((text) => text.textContent?.includes('\uE4E5')).length,
      )
  const drawn = await quarterRests()
  await page.keyboard.press('Backspace')
  assert.deepEqual(await savedVoices(page, 0, 31), [
    'r:half r:quarter D3+G3+B3:quarter',
    '(r:quarter) B2+D3+G3:quarter r:half',
  ])
  assert.equal(await quarterRests(), drawn - 1)
  await page.keyboard.press('Shift+M')
  assert.deepEqual(await savedVoices(page, 0, 31), [
    'r:quarter B2+D3+G3:quarter r:quarter D3+G3+B3:quarter',
  ])

  await page.keyboard.press('Control+a')
  assert.equal(
    await page.locator('.status .mode-detail').textContent(),
    'measures 1 to 37 of 37 · both staves',
  )
  // The browser's own Ctrl+A would have selected the page's text.
  assert.equal(await page.evaluate(() => String(getSelection())), '')
  await page.keyboard.press('Shift+R')
  assert.deepEqual(await savedVoices(page, 0, 1), [
    'r:quarter C3+E3+A3:half E3+A3+C4:quarter',
  ])
  await page.keyboard.press('Shift+X')
  assert.deepEqual(await savedVoices(page, 0, 1), [
    'r:quarter C3+E3+A3:quarter r:quarter E3+A3+C4:eighth r:eighth',
  ])
  assert.deepEqual(errors, [])
})

test('the piano keys are shown for a mouse when they are asked for, and a click writes a note', async () => {
  const { page, errors } = await openApp()
  await newRecorderScore(page, 'Clicked')
  await page.keyboard.press('n')
  const piano = page.getByRole('group', { name: 'Piano keys' })
  assert.equal(await piano.count(), 0)
  const button = page.getByRole('button', { name: /^Piano keys/ })
  await button.click()
  assert.equal(await button.getAttribute('aria-pressed'), 'true')
  await piano.getByRole('button', { name: 'G5', exact: true }).click()
  await piano
    .getByRole('button', { name: 'F♯5' })
    .click({ position: { x: 9, y: 9 } })
  const events = firstVoice(await savedScore(page, 'Clicked'), 0)
  assert.deepEqual(
    events?.slice(0, 2).map(({ notes }) => notes.map((n) => n.step + n.alter)),
    [['G0'], ['F1']],
  )
  await button.click()
  assert.equal(await piano.count(), 0)
  assert.deepEqual(errors, [])
})

test('the piano keys are shown in every mode, View too, light what is selected or sounds, and write a note only in Notes', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const piano = page.getByRole('group', { name: 'Piano keys' })
  const button = page.getByRole('button', { name: /^Piano keys/ })
  const key = (name: string) => piano.getByRole('button', { name, exact: true })
  const lit = () =>
    piano
      .locator('[data-lit]')
      .evaluateAll((keys) => keys.map((one) => one.getAttribute('aria-label')))
  assert.equal(await button.getAttribute('aria-disabled'), null)
  await button.click()
  assert.equal(await button.getAttribute('aria-pressed'), 'true')
  for (const pressed of ['Home', 'm']) await page.keyboard.press(pressed)
  assert.deepEqual(await lit(), ['E4', 'F4', 'G4'])

  // While the score plays, the left hand's chord is lit with the melody.
  await page.keyboard.press('Space')
  await piano.locator('[data-lit][data-midi="48"]').waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Play' }).waitFor()

  // A key sounds and writes nothing while viewing, and in Normal. In Notes
  // it writes over the note the cursor is on, the last that was selected.
  await key('A4').click()
  await page.keyboard.press('e')
  await piano.waitFor()
  await key('A4').click()
  const melody = (score: Score) =>
    firstVoice(score, 0)?.map(({ notes }) => notes.map((n) => n.step).join())
  assert.deepEqual(melody(await savedScore(page, 'Ode to Joy')), [
    ...['E', 'E', 'F', 'G'],
  ])
  await page.keyboard.press('n')
  await key('A4').click()
  assert.deepEqual(melody(await savedScore(page, 'Ode to Joy')), [
    ...['E', 'E', 'F', 'A'],
  ])
  await page.keyboard.press('z')
  await piano.waitFor()
  await button.click()
  assert.equal(await piano.count(), 0)
  assert.deepEqual(errors, [])
})

test('a piano key sounds and changes nothing in any mode but Notes, whatever is selected, nor in a score from a link', async () => {
  const { page, errors } = await openApp(pianoNoted)
  await openSample(page, 'Ode to Joy')
  await page.getByRole('button', { name: /^Piano keys/ }).click()
  const mode = page.locator('.status .mode')
  const assertOnlySounds = async (on: Page, where: string) => {
    const before = (await pianoNotes(on)).length
    await on
      .getByRole('group', { name: 'Piano keys' })
      .getByRole('button', { name: 'A4', exact: true })
      .click()
    const made = (await pianoNotes(on)).slice(before)
    assert.deepEqual(
      made.map(({ hertz }) => hertz),
      [440],
      where,
    )
    assert.equal(await on.locator('.status .notice').count(), 0, where)
  }
  await assertOnlySounds(page, 'View')
  for (const [name, keys] of [
    ['Normal', ['e']],
    ['Fingers', ['#']],
    ['Lyrics', ['Escape', 'w']],
    ['Chords', ['Escape', 'q']],
    ['Measures', ['Escape', 'm']],
    ['Select', ['Escape', 'v', 'l']],
  ] as const) {
    for (const key of keys) await page.keyboard.press(key)
    assert.equal(await mode.textContent(), name)
    await assertOnlySounds(page, name)
  }
  await page.keyboard.press('Escape')
  const { leftHand } = await firstLine(page)
  const [low] = leftHand
  assert.ok(low)
  await page.mouse.click(low.x, low.y)
  await page.locator('.overlay .picked').first().waitFor()
  await assertOnlySounds(page, 'one note of a chord')

  // The words as text have the room under the score to themselves.
  await openVersesAsText(page)
  await versesBox(page).waitFor()
  assert.equal(await page.getByRole('group', { name: 'Piano keys' }).count(), 0)
  assert.deepEqual(
    (await savedScore(page, 'Ode to Joy')).parts,
    odeToJoy().parts,
  )

  const linked = await openLink(linkTo(odeToJoy()))
  await linked.page.evaluate(pianoNoted)
  await linked.page.locator('.systems svg').first().waitFor()
  await linked.page.getByRole('button', { name: /^Piano keys/ }).click()
  await assertOnlySounds(linked.page, 'a score from a link')
  await linked.page.getByRole('button', { name: 'Keep in my library' }).click()
  await linked.page
    .getByRole('region', { name: 'From a link' })
    .waitFor({ state: 'detached' })
  assert.deepEqual(
    (await savedScore(linked.page, 'Ode to Joy')).parts,
    odeToJoy().parts,
  )
  assert.deepEqual([...errors, ...linked.errors], [])
})

test('a piano key sounds as it goes down, and keys pressed one after another sound together', async () => {
  const { page, errors } = await openApp(pianoNoted)
  await openSample(page, 'Ode to Joy')
  await page.getByRole('button', { name: /^Piano keys/ }).click()
  const piano = page.getByRole('group', { name: 'Piano keys' })
  await piano.getByRole('button', { name: 'C4', exact: true }).hover()
  await page.mouse.down()
  assert.equal((await pianoNotes(page)).length, 1)
  await page.mouse.up()
  for (const name of ['E4', 'G4']) {
    await piano.getByRole('button', { name, exact: true }).click()
  }
  const notes = await pianoNotes(page)
  assert.deepEqual(
    notes.map(({ hertz }) => Math.round(hertz)),
    [262, 330, 392],
  )
  // Each has its second and a half, whatever is pressed after it.
  for (const { start, end } of notes) assert.ok(end - start >= 1.5)
  assert.deepEqual(errors, [])
})

test('while a take is played in, a piano key makes no sound a microphone could hear, and says why', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.evaluate(pianoNoted)
  await newPianoScore(page, 'Quiet')
  await page.getByRole('button', { name: /^Piano keys/ }).click()
  const key = page
    .getByRole('group', { name: 'Piano keys' })
    .getByRole('button', { name: 'A4', exact: true })
  await page.evaluate(() => window.standIn.allow())
  await startFromMicrophone(page)
  const reason = page
    .locator('.status')
    .getByText('Playing in. Stop or Esc ends the take.')
  for (const phase of ['Measuring the microphone’s delay', 'Counting in']) {
    await page.getByText(phase).waitFor()
    await key.click()
    await reason.waitFor()
  }
  await page.locator('.playhead').waitFor()
  await key.click()
  assert.deepEqual(await pianoNotes(page), [])
  await page.getByRole('button', { name: 'Stop' }).click()
  await takeIsOver(page)
  assert.deepEqual(staffMeasures(await savedScore(page, 'Quiet')), EMPTY_STAVES)
  await key.click()
  assert.equal((await pianoNotes(page)).length, 1)
  assert.deepEqual(errors, [])
})

// How far apart on the page two notes a step apart are drawn.
function staffStep(page: Page): Promise<number> {
  return page.evaluate(() => {
    const [top, second] = [
      ...document.querySelectorAll('.systems .vf-stave path'),
    ].map((line) => line.getBoundingClientRect().y)
    return ((second ?? 0) - (top ?? 0)) / 2
  })
}

// The notes of the first chord of the left hand of Ode to Joy, as saved.
async function firstChord(page: Page): Promise<string | undefined> {
  const score = await savedScore(page, 'Ode to Joy')
  return score.parts[0]?.staves[1]?.measures[0]?.voices[0]?.events[0]?.notes
    .map((note) => `${note.step}${note.octave}`)
    .join(' ')
}

test('a note dragged up with the mouse goes up a step for each step dragged, one Undo takes the drag back, and Shift+U gives it again', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const second = (await firstLine(page)).melody[1]
  assert.ok(second)
  const step = await staffStep(page)
  // The press selects the note, so nothing is selected first.
  await page.mouse.move(second.x, second.y)
  await page.mouse.down()
  await page.mouse.move(second.x, second.y - 2 * step - 1, { steps: 4 })
  await page.mouse.up()
  const names = (score: Score) =>
    firstVoice(score, 0)?.map(({ notes }) =>
      notes.map((note) => `${note.step}${note.octave}`).join(),
    )
  assert.deepEqual(names(await savedScore(page, 'Ode to Joy')), [
    'E4',
    'G4',
    'F4',
    'G4',
  ])
  await page.keyboard.press('u')
  assert.deepEqual(names(await savedScore(page, 'Ode to Joy')), [
    'E4',
    'E4',
    'F4',
    'G4',
  ])
  await page.keyboard.press('Shift+U')
  assert.deepEqual(names(await savedScore(page, 'Ode to Joy')), [
    'E4',
    'G4',
    'F4',
    'G4',
  ])
  assert.deepEqual(errors, [])
})

test('notes dragged across are all given the length a button names, and copied by a button into another score', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const paste = page.getByRole('button', { name: 'Paste', exact: true })
  assert.equal(await paste.getAttribute('aria-disabled'), 'true')
  assert.match(
    (await paste.getAttribute('title')) ?? '',
    /Nothing copied\. Select notes/,
  )
  const { melody } = await firstLine(page)
  const [first, fourth] = [melody[0], melody[3]]
  assert.ok(first && fourth)
  await page.mouse.move(first.x, first.y)
  await page.mouse.down()
  await page.mouse.move(fourth.x, fourth.y, { steps: 8 })
  await page.mouse.up()
  const status = page.locator('.status')
  assert.equal(await status.locator('.mode').textContent(), 'Select')
  assert.equal(await status.locator('.mode-detail').textContent(), '4 notes')
  const dragged = await status.locator('.said').textContent()
  assert.equal(
    dragged,
    'To all: length, hold, pitch, Copy, Delete. Esc or a move ends.',
  )
  await page.getByRole('button', { name: 'Length: eighth note' }).click()
  const eighths = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(
    firstVoice(eighths, 0)
      ?.filter(({ notes }) => notes.length > 0)
      .map(({ duration }) => duration.base),
    ['eighth', 'eighth', 'eighth', 'eighth'],
  )
  await page.getByRole('button', { name: 'Copy', exact: true }).click()
  await page.getByText(/^Copied 4 notes and 3 rests\. /).waitFor()

  await page.getByRole('link', { name: 'Back to the library' }).click()
  await openSample(page, 'Study in A minor')
  await page.keyboard.press('e')
  await paste.click()
  const pasted = await savedScore(page, 'Study in A minor')
  assert.deepEqual(
    firstVoice(pasted, 0)
      ?.slice(0, 3)
      .map(({ notes }) => notes.map(({ step }) => step).join()),
    ['E', '', 'E'],
  )
  assert.deepEqual(errors, [])
})

test('a drag let go outside the score is over: a later press drawn over the music leaves what was done since', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const second = (await firstLine(page)).melody[1]
  const heading = await page.locator('.sheet .heading').boundingBox()
  assert.ok(second && heading)
  const step = await staffStep(page)
  await page.mouse.move(second.x, second.y)
  await page.mouse.down()
  await page.mouse.move(second.x, second.y - 2 * step - 1, { steps: 4 })
  // Outside the music the note still follows, and there the drag ends.
  await page.mouse.move(second.x, heading.y + 5, { steps: 4 })
  await page.mouse.up()
  const dragged = await melodyIn(page, 0)
  assert.notEqual(dragged[1], 'G4')
  await page.getByRole('button', { name: 'Add a measure after' }).click()
  const measures = async () =>
    (await savedScore(page, 'Ode to Joy')).measures.length
  assert.equal(await measures(), 17)
  // Pressed on the heading, and drawn over the music.
  await page.mouse.move(second.x, heading.y + 5)
  await page.mouse.down()
  await page.mouse.move(second.x, second.y + 3 * step, { steps: 6 })
  await page.mouse.up()
  assert.equal(await measures(), 17)
  assert.deepEqual(await melodyIn(page, 0), dragged)
  assert.deepEqual(errors, [])
})

test('a key pressed during a drag is not undone by the rest of it, and Escape puts the note back and ends it', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const second = (await firstLine(page)).melody[1]
  assert.ok(second)
  const step = await staffStep(page)
  const drawUp = async () => {
    await page.mouse.move(second.x, second.y)
    await page.mouse.down()
    await page.mouse.move(second.x, second.y - 2 * step - 1, { steps: 4 })
  }
  await drawUp()
  assert.deepEqual(await melodyIn(page, 0), ['E4', 'G4', 'F4', 'G4'])
  await page.keyboard.press('Escape')
  assert.deepEqual(await melodyIn(page, 0), ['E4', 'E4', 'F4', 'G4'])
  await page.mouse.move(second.x, second.y - 5 * step, { steps: 4 })
  await page.mouse.up()
  assert.deepEqual(await melodyIn(page, 0), ['E4', 'E4', 'F4', 'G4'])

  await drawUp()
  await page.keyboard.press('Control+b')
  await page.mouse.move(second.x, second.y - 5 * step, { steps: 4 })
  await page.mouse.up()
  assert.deepEqual(await melodyIn(page, 0), ['E4', 'G4', 'F4', 'G4'])
  const { measures } = await savedScore(page, 'Ode to Joy')
  assert.equal(measures.length, 17)
  assert.deepEqual(errors, [])
})

test('a click that wobbles, and a drag from blank staff beside a note, move no note', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const [, second, third] = (await firstLine(page)).melody
  assert.ok(second && third)
  const step = await staffStep(page)
  const between = (second.x + third.x) / 2
  for (const [x, y, by] of [
    [second.x, second.y, 6],
    [between, second.y, 8 * step],
    [second.x, second.y - 6 * step, 5 * step],
  ] as const) {
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x, y + by, { steps: 4 })
    await page.mouse.up()
    assert.deepEqual(await melodyIn(page, 0), ['E4', 'E4', 'F4', 'G4'])
  }
  assert.equal(
    await page.getByRole('button', { name: 'Undo' }).isDisabled(),
    true,
  )
  assert.deepEqual(errors, [])
})

test('a note dragged far past the staff stops at the piano’s last key, and the score opens again', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const second = (await firstLine(page)).melody[1]
  assert.ok(second)
  const step = await staffStep(page)
  await page.mouse.move(second.x, second.y)
  await page.mouse.down()
  await page.mouse.move(second.x, second.y - 45 * step, { steps: 9 })
  await page.mouse.up()
  assert.deepEqual(await melodyIn(page, 0), ['E4', 'C8', 'F4', 'G4'])
  await page.reload()
  await page.locator('.systems svg').first().waitFor()
  assert.deepEqual(errors, [])
})

test('a note added to a chord goes down through it by the arrow key and leaves its other notes', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const [top] = (await firstLine(page)).leftHand
  assert.ok(top)
  await page.mouse.click(top.x, top.y)
  await page.getByRole('button', { name: 'Add note' }).click()
  assert.equal(await firstChord(page), 'C3 E3 G3 B3')
  for (let press = 0; press < 6; press += 1) {
    await page.keyboard.press('ArrowDown')
  }
  assert.equal(await firstChord(page), 'G2 C3 E3 G3')
  assert.equal(await page.locator('.overlay .picked').count(), 1)
  // Delete takes it, and pressed again nothing more.
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Backspace')
  assert.equal(await firstChord(page), 'C3 E3 G3')
  assert.deepEqual(errors, [])
})

test('of one pitch on two strings of a guitar, the note picked is the one deleted', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Study in A minor')
  await page.keyboard.press('e')
  const neck = page.getByRole('img', { name: /^Fretboard/ })
  // The note is on the fifth string. The same pitch is put on the sixth.
  await neck.locator('rect.pick:has(title:text-is("String 6, fret 5"))').click()
  const strings = async () =>
    firstVoice(await savedScore(page, 'Study in A minor'), 0)?.[0]?.notes.map(
      ({ step, string }) => `${step} on ${string}`,
    )
  const both = await strings()
  assert.equal(both?.length, 2)
  await page.keyboard.press(';')
  await page.keyboard.press(';')
  await page.keyboard.press('Backspace')
  assert.deepEqual(await strings(), both?.slice(0, 1))
  assert.deepEqual(errors, [])
})

test('the switch in Options has J and K go through a chord’s notes before the next staff, and off they go straight to it', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const shown = () =>
    page.locator('.status :is(.mode, .mode-detail)').allTextContents()
  // Off, J goes to the left hand's chord and K straight back.
  for (const key of ['j', 'k', 'j']) await page.keyboard.press(key)
  assert.deepEqual(await shown(), ['Normal'])
  await openFrom(page, 'Options')
  const through = page.getByRole('checkbox', {
    name: /^J K through a chord/,
  })
  await through.check()
  await page.keyboard.press('Escape')
  await page.keyboard.press('k')
  assert.deepEqual(await shown(), ['Normal · One note', 'C3, lowest of 3'])
  for (const key of ['k', 'k']) await page.keyboard.press(key)
  assert.deepEqual(await shown(), ['Normal · One note', 'G3, highest of 3'])
  await page.keyboard.press('k')
  assert.deepEqual(await shown(), ['Normal'])
  assert.equal(await page.locator('.overlay .picked').count(), 0)
  assert.deepEqual(errors, [])
})

test('the switch in Options has the arrows do what H, J, K, and L do, and off Down changes the pitch', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  await page.keyboard.press('ArrowDown')
  assert.equal((await melodyIn(page, 0))[0], 'D4')
  await openFrom(page, 'Options')
  await page
    .getByRole('checkbox', {
      name: /^Arrows as H J K L/,
    })
    .check()
  await page.keyboard.press('Escape')
  // Down goes to the left hand's chord, and with Shift moves it a step.
  await page.keyboard.press('ArrowDown')
  assert.equal((await melodyIn(page, 0))[0], 'D4')
  assert.equal(await firstChord(page), 'C3 E3 G3')
  await page.keyboard.press('Shift+ArrowDown')
  assert.equal(await firstChord(page), 'B2 D3 F3')
  // A button's tooltip and Help name the arrows by what they do now.
  assert.equal(
    await page
      .getByRole('button', { name: 'Up a step', exact: true })
      .getAttribute('title'),
    'Up a step (Shift+↑ or Shift+K)',
  )
  await openFrom(page, 'Help')
  assert.equal(
    await page
      .getByRole('listitem')
      .filter({ hasText: 'Change its pitch' })
      .locator('kbd')
      .textContent(),
    'Shift+↑ Shift+↓',
  )
  assert.deepEqual(errors, [])
})

test('a click on one head of a chord picks that note, and the bar under the score moves and deletes it alone', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  assert.equal(await firstChord(page), 'C3 E3 G3')
  // The first chord's heads are the left hand's first three, from the top.
  const [top] = (await firstLine(page)).leftHand
  assert.ok(top)
  await page.mouse.click(top.x, top.y)
  assert.deepEqual(
    await page.locator('.status :is(.mode, .mode-detail)').allTextContents(),
    ['Normal · One note', 'G3, highest of 3'],
  )
  assert.equal(await page.locator('.overlay .picked').count(), 1)
  const under = page.getByRole('toolbar', { name: 'Notes' })
  await under.getByRole('button', { name: 'Up a step' }).click()
  assert.equal(await firstChord(page), 'C3 E3 A3')
  await under.getByRole('button', { name: 'Delete' }).click()
  assert.equal(await firstChord(page), 'C3 E3')
  assert.deepEqual(errors, [])
})

test('a key that does nothing where it is pressed says so with the button that makes it work', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const mode = page.locator('.status .mode')
  const offer = page.locator('.status .offer').getByRole('button')
  await page.keyboard.press('c')
  await page.getByText('Viewing. E to edit.').waitFor()
  assert.equal(await offer.textContent(), 'Edit')
  await offer.click()
  assert.equal(await mode.textContent(), 'Normal')
  assert.equal(await offer.count(), 0)

  await page.keyboard.press('c')
  assert.equal(await offer.textContent(), 'Notes')
  await offer.click()
  assert.equal(await mode.textContent(), 'Notes')
  const untouched = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(firstVoice(untouched, 0)?.[0]?.notes, [
    { step: 'E', alter: 0, octave: 4 },
  ])
  assert.deepEqual(errors, [])
})

test('the + adds a measure, and the Measure menu sets the key from the selected measure and deletes it', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const saved = async () => {
    const { measures } = await savedScore(page, 'Ode to Joy')
    return { count: measures.length, sharps: measures[0]?.key.fifths }
  }
  assert.deepEqual(await saved(), { count: 16, sharps: 0 })
  await page.getByRole('button', { name: 'Add a measure after' }).click()
  assert.deepEqual(await saved(), { count: 17, sharps: 0 })

  const menu = page.getByRole('dialog', { name: 'Measure' })
  await openFrom(page, 'Measure')
  await menu
    .getByRole('combobox', { name: 'Key from here' })
    .selectOption({ label: 'G major, E minor' })
  // A choice is only one passed by an arrow key until it is set.
  assert.deepEqual(await saved(), { count: 17, sharps: 0 })
  await menu.getByRole('button', { name: 'Set Key from here' }).click()
  await menu.waitFor({ state: 'hidden' })
  assert.deepEqual(await saved(), { count: 17, sharps: 1 })

  await openFrom(page, 'Measure')
  await menu
    .getByRole('button', { name: 'Delete the selected measures' })
    .click()
  assert.deepEqual(await saved(), { count: 16, sharps: 1 })
  assert.deepEqual(errors, [])
})

test('a menu opened from the foot of the page stands whole over its button', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  await openFrom(page, 'Rests')
  const menu = await page.getByRole('dialog', { name: 'Rests' }).boundingBox()
  const opener = await page
    .getByRole('button', { name: 'Rests', exact: true })
    .boundingBox()
  const last = await page
    .getByRole('button', { name: 'Make this staff one voice' })
    .boundingBox()
  assert.ok(menu && opener && last)
  assert.ok(menu.y >= 0 && menu.y + menu.height <= opener.y)
  assert.ok(last.y + last.height <= menu.y + menu.height)
  assert.deepEqual(errors, [])
})

test('“This score” is there while viewing, and what changes the score there waits for Edit', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const menu = page.getByRole('dialog', { name: 'This score' })
  await openFrom(page, 'This score')
  const download = page.waitForEvent('download')
  await menu.getByRole('button', { name: 'Export MusicXML' }).click()
  assert.equal((await download).suggestedFilename(), 'Ode to Joy.musicxml')

  // The menu is still open after an export, for what is done next.
  assert.equal(
    await menu.getByRole('textbox', { name: 'Title' }).inputValue(),
    'Ode to Joy',
  )
  await menu.getByRole('textbox', { name: 'Title' }).fill('Ode')
  await menu.getByRole('textbox', { name: 'Title' }).press('Enter')
  // Enter closes the menu, so why nothing changed is read in the status line.
  await menu.waitFor({ state: 'hidden' })
  await page.locator('.status').getByText('Viewing. E to edit.').waitFor()
  await page.locator('.status .offer').getByRole('button').click()
  // What was typed waits there, and is taken once editing is on.
  await openFrom(page, 'This score')
  assert.equal(
    await menu.getByRole('textbox', { name: 'Title' }).inputValue(),
    'Ode',
  )
  await menu.getByRole('textbox', { name: 'Title' }).press('Enter')
  await page
    .getByRole('heading', { name: 'Ode', exact: true })
    .first()
    .waitFor()
  // The composer goes by a button that says so, and not by an empty field.
  await openFrom(page, 'This score')
  await menu.getByRole('textbox', { name: 'Composer' }).fill('')
  await menu.getByRole('textbox', { name: 'Composer' }).press('Enter')
  assert.ok((await savedScore(page, 'Ode')).composer)
  await menu.getByRole('button', { name: 'Remove the composer’s name' }).click()
  assert.equal((await savedScore(page, 'Ode')).composer, undefined)
  assert.deepEqual(errors, [])
})

test('Help opens from the library and from a score, starts with the first things, and its search finds a thing with its key, its button, and its typed word side by side', async () => {
  const { page, errors } = await openApp()
  const help = page.getByRole('dialog', { name: 'Help' })
  await page.getByRole('button', { name: 'Help', exact: true }).click()
  await help.getByRole('heading', { name: 'First things' }).waitFor()
  assert.equal(await help.locator('ol.help-rows > li').count(), 22)
  await help.getByText('Change its pitch, or drag it up or down').waitFor()
  await help
    .getByText('Mouse: drag across them, or click the last one with Shift')
    .waitFor()
  await help.getByRole('button', { name: 'Close' }).click()

  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('F1')
  await help.getByRole('heading', { name: 'Modes' }).waitFor()
  const found = help.getByRole('list', { name: 'Found' }).getByRole('listitem')
  const told = () =>
    found.evaluateAll((rows) =>
      rows.map((row) =>
        [...row.querySelectorAll(':scope > span, kbd, .where, code')].map(
          (part) => part.textContent,
        ),
      ),
    )
  const search = help.getByRole('searchbox', { name: 'Search Help' })
  await search.fill('fermata')
  assert.deepEqual(await told(), [
    ['Fermata', 'Shift+Y', '“Marks” on the editing bar'],
  ])
  await search.fill('key from')
  assert.deepEqual(await told(), [
    ['Key from here', '“Measure” on the editing bar', ':key …'],
  ])
  // What is called by the word comes before the rest of its kind.
  await search.fill('copy')
  assert.deepEqual(await told(), [
    ['Copy', 'Ctrl+C', 'bar under the score'],
    ['Save a copy', 'Ctrl+S', '“This score” on the top bar'],
  ])
  // Any name a newcomer has for a thing finds it, whole words first.
  await search.fill('bar')
  assert.ok((await told()).length > 10)
  assert.equal((await told()).at(-1)?.[0], 'Recorder fingering')
  await search.fill('xyzzy')
  assert.equal(await found.textContent(), 'Nothing here has those words.')
  await search.fill('')
  await help.getByRole('button', { name: 'Every key of this mode' }).click()
  await help.waitFor({ state: 'hidden' })
  await page.locator('.palette').waitFor()
  assert.deepEqual(errors, [])
})

test('Shift and a click on the other staff selects to there on the first staff, and offers both staves', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const { melody, leftHand } = await firstLine(page)
  // The left hand's chord of the second measure, after the three notes of
  // its first.
  const [first, under] = [melody[0], leftHand[3]]
  assert.ok(first && under)
  await page.mouse.click(first.x, first.y)
  await page.keyboard.down('Shift')
  await page.mouse.click(under.x, under.y)
  await page.keyboard.up('Shift')
  await page
    .getByText('A selection stays on one staff: press M twice for both.')
    .waitFor()
  assert.equal(await page.locator('.overlay .selected').count(), 5)
  await page.locator('.status .offer').getByRole('button').click()
  // The two measures on both staves are a selection of Measures.
  assert.equal(await page.locator('.status .mode').textContent(), 'Select')
  assert.equal(
    await page.locator('.status .mode-detail').textContent(),
    'measures 1 to 2 of 16 · both staves',
  )
  assert.deepEqual(errors, [])
})

// What the bars have to press: the hint and the name of each button and
// link that is in sight, and the words on each that opens a menu.
function onTheBars(page: Page) {
  return page.evaluate(() => {
    const tools = [
      ...document.querySelectorAll<HTMLElement>('.bar :is(button, a)'),
    ].filter((tool) => tool.checkVisibility())
    return {
      hints: tools.flatMap((tool) => [
        tool.title,
        tool.getAttribute('aria-label') ?? '',
      ]),
      openers: tools
        .filter((tool) => tool.hasAttribute('popovertarget'))
        .map((tool) => tool.getAttribute('aria-label') ?? tool.textContent),
    }
  })
}

// What a menu has to press, once its button has opened it: the hint of
// each button, and the words of each choice.
async function inTheMenu(page: Page, name: string): Promise<string[]> {
  await openFrom(page, name)
  const held = await page
    .locator('[popover]:popover-open :is(button, option, label)')
    .evaluateAll((all) =>
      all.map((one) => (one as HTMLElement).title || (one.textContent ?? '')),
    )
  await page.getByRole('button', { name, exact: true }).click()
  return held
}

// Whether a mode gives a command's keys to another command of its own, as
// Measures gives H and L to its measures.
function isTakenOver(command: Command, where: Where): boolean {
  const others = keysOf(command).map((key) => commandOn(key, where))
  return (
    others.length > 0 &&
    others.every((other) => other !== undefined && other !== command)
  )
}

test('every command the table gives a button has it on the screen: on the top and editing bars and in the menus in every mode that offers it, and under the score in one that does', async () => {
  const { page, errors } = await openApp()
  // The menu that holds the commands of each place that has one.
  const menuOf: Partial<Record<Place, string>> = {
    measure: 'Measure',
    score: 'This score',
    marks: 'Marks',
    octaves: 'Octave lines',
    rests: 'Rests',
    transpose: 'Transpose',
    help: 'Help',
  }
  const menus = [...Object.values(menuOf), 'Options']
  const editing: [ModeName, string[]][] = [
    ['normal', ['e']],
    ['notes', ['n']],
    ['fingers', ['Escape', '#']],
    ['lyrics', ['Escape', 'w']],
    ['chords', ['Escape', 'q']],
    ['measures', ['Escape', 'm']],
  ]
  const missing: string[] = []
  for (const instrument of ['piano', 'guitar', 'recorder'] as const) {
    if (instrument === 'piano') await openSample(page, 'Ode to Joy')
    if (instrument === 'guitar') await openSample(page, 'Study in A minor')
    if (instrument === 'recorder') {
      await newRecorderScore(page, 'Whistled')
      await page.keyboard.press('z')
    }
    // While viewing, the screen keeps to the top bar and “This score”.
    const viewing = await onTheBars(page)
    assert.deepEqual(viewing.openers, ['This score', 'Options', 'Help'])
    const held = new Map<string, string[]>()
    const underTheScore = new Set<string>()
    for (const [mode, keys] of editing) {
      for (const key of keys) await page.keyboard.press(key)
      assert.equal(
        await page.locator('.status .mode').textContent(),
        MODE_WORD[mode],
      )
      const where = { mode, instrument }
      const { hints, openers } = await onTheBars(page)
      // A menu holds the same whatever the mode, so each is read once, and
      // its button looked for in every mode.
      if (mode === 'normal') {
        for (const menu of menus) held.set(menu, await inTheMenu(page, menu))
      }
      for (const command of COMMANDS) {
        const { button, title, oneOf, name } = command
        if (!button || !isOffered(command, where)) continue
        if (isTakenOver(command, where)) continue
        // A part is changed to the instruments that it is not for.
        if (command.id === `instrument-${instrument}`) continue
        const onBar = hints.some((hint) => hint.startsWith(title))
        if (button === 'under' && onBar) underTheScore.add(title)
        if (button === 'top' || button === 'edit') {
          if (!onBar) missing.push(`${title}, in ${mode} on a ${instrument}`)
        }
        const menu = menuOf[button]
        if (!menu) continue
        // A choice is listed by its name, or by what its title says after
        // the name of what is chosen.
        const words = name ?? (oneOf ? title.slice(oneOf.length + 2) : title)
        const isHeld = held
          .get(menu)
          ?.some((hint) => hint.startsWith(title) || hint === words)
        if (!openers.includes(menu) || !isHeld) {
          missing.push(`${title}, in ${mode} on a ${instrument}`)
        }
      }
    }
    for (const command of COMMANDS) {
      const isHere = editing.some(([mode]) =>
        isOffered(command, { mode, instrument }),
      )
      if (command.button !== 'under' || !isHere) continue
      if (!underTheScore.has(command.title)) {
        missing.push(`${command.title}, under the score on a ${instrument}`)
      }
    }
    await page.getByRole('link', { name: 'Back to the library' }).click()
  }
  assert.deepEqual(missing, [])
  assert.deepEqual(errors, [])
})

// What the list of things to check says, line by line.
function checkLines(page: Page): Promise<string[]> {
  return page
    .locator('.check-list .check-line')
    .evaluateAll((lines) =>
      lines.map((line) => line.lastChild?.textContent ?? ''),
    )
}

test('a score with four things to check is walked down to none by its keys, each said in a sentence and counted', async () => {
  const { page, errors } = await openApp()
  await page.locator('input[type=file]').setInputFiles(FOUR_TO_CHECK)
  await page.locator('.systems svg').first().waitFor()
  // The way in says how many there are, and each has a tag on the page that
  // says its kind, and the whole of it to whoever points at it.
  const wayIn = page.locator('.bar.top').getByRole('button', {
    name: '4 to check',
  })
  await wayIn.waitFor()
  const tags = page.locator('.overlay .check-tag')
  assert.deepEqual(await tags.allTextContents(), [
    'short',
    'long',
    'low',
    'jump',
  ])
  assert.deepEqual(
    await page
      .locator('.overlay .check-mark')
      .evaluateAll((marks) => marks.map((mark) => (mark as HTMLElement).title)),
    FOUR_LINES,
  )
  await page.keyboard.press('!')
  assert.deepEqual(await checkLines(page), FOUR_LINES)

  const said = page.locator('.status .notice')
  const place = page.locator('.status .checking')
  await page.keyboard.press('F8')
  assert.equal(await said.textContent(), '1 of 4 to check.')
  assert.equal(await place.textContent(), FOUR_LINES[0])
  await page.keyboard.press('e')
  await page.keyboard.press('F8')
  assert.equal(await said.textContent(), '2 of 4 to check. Enter passes it.')
  await page.keyboard.press('Shift+F8')
  await page.keyboard.press('Enter')
  assert.equal(await said.textContent(), 'Passed as right. 3 left to check.')
  assert.equal(await place.textContent(), FOUR_LINES[1])
  assert.deepEqual(await checkLines(page), FOUR_LINES.slice(1))
  await page
    .locator('.bar.top')
    .getByRole('button', { name: '3 to check' })
    .waitFor()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  assert.equal(await said.textContent(), 'Passed as right. 1 left to check.')
  await page.keyboard.press('Enter')
  assert.equal(
    await said.textContent(),
    'Passed as right. Nothing left to check.',
  )
  assert.equal(await tags.count(), 0)
  assert.equal(await page.locator('.bar.top .to-check').count(), 0)
  await page
    .getByLabel('To check')
    .getByText('Nothing left to check.')
    .waitFor()
  await page.keyboard.press('F8')
  assert.equal(await said.textContent(), 'Nothing left to check.')

  // Each was one step, which Undo takes back with its mark.
  await page.keyboard.press('u')
  assert.deepEqual(await checkLines(page), FOUR_LINES.slice(3))
  assert.deepEqual(await tags.allTextContents(), ['jump'])
  assert.deepEqual(errors, [])
})

test('the import report is a way in to the list, and a press on a line goes to its measure with what can be done', async () => {
  const { page, errors } = await openApp()
  await page.locator('input[type=file]').setInputFiles(FOUR_TO_CHECK)
  await page.locator('.systems svg').first().waitFor()
  const report = page.getByLabel('Import report')
  // The count is said once, in the top bar.
  assert.equal(await page.getByText('4 to check').count(), 1)
  await report.getByRole('button', { name: 'Show what to check' }).click()
  const list = page.getByLabel('To check')
  await list.getByRole('button', { name: /Measure 4: 5 beats where/ }).click()
  assert.equal(
    await page.locator('.status .checking').textContent(),
    FOUR_LINES[1],
  )
  // While viewing, what can be done is shown and says why it does nothing.
  const right = list.getByRole('button', { name: 'Right as written' })
  assert.equal(await right.isDisabled(), true)
  await list.getByText('Viewing. E to edit.').waitFor()
  await page.keyboard.press('e')
  await list.getByRole('button', { name: /Measure 2: 3 beats where/ }).click()
  await list.getByRole('button', { name: 'Fill with rests' }).click()
  assert.deepEqual(await checkLines(page), FOUR_LINES.slice(1))
  assert.equal(
    await page.locator('.status .notice').textContent(),
    '3 left to check.',
  )
  await page.keyboard.press('u')
  assert.deepEqual(await checkLines(page), FOUR_LINES)
  assert.deepEqual(errors, [])
})

test('while the words are typed as text the list stands clear of them, Enter there passes nothing, and what the list does keeps the words', async () => {
  const { page, errors } = await openApp()
  await page.locator('input[type=file]').setInputFiles(FOUR_TO_CHECK)
  await page.locator('.systems svg').first().waitFor()
  for (const key of ['!', 'e', 'w']) await page.keyboard.press(key)
  await page.getByRole('button', { name: 'As text' }).click()
  const words = versesBox(page)
  await words.fill('one')
  await page.keyboard.press('Enter')
  await page.keyboard.insertText('two')
  assert.equal((await checkLines(page)).length, 4)
  const list = page.getByLabel('To check', { exact: true })
  const [panel, form] = await Promise.all([
    list.boundingBox(),
    page.locator('.verse-text').boundingBox(),
  ])
  assert.ok(panel && form && panel.y + panel.height <= form.y + 0.5)

  // With the focus outside the text, Enter keeps the words and that is all.
  await list.getByRole('heading', { name: 'To check' }).click()
  await page.keyboard.press('Enter')
  assert.equal(await words.count(), 0)
  assert.equal((await checkLines(page)).length, 4)
  assert.equal(await page.locator('.status .notice').count(), 0)
  await page.keyboard.press('w')
  await page.getByRole('button', { name: 'As text' }).click()

  await list.getByRole('button', { name: /Measure 2: 3 beats where/ }).click()
  await page.getByText('1 of 4 to check.').waitFor()
  assert.equal(await words.count(), 0)
  assert.deepEqual(
    await page
      .locator('.systems')
      .getByText(/^(one|two)$/)
      .allTextContents(),
    ['one', 'two'],
  )
  assert.deepEqual(errors, [])
})

test('a score read from pages before its measures to check were kept in it has them marked when the library is next opened, but for those already passed', async () => {
  const context = await newContext()
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const score = odeToJoy()
  const read = {
    ...score,
    measures: score.measures.map((meta, recognized) => ({
      ...meta,
      recognized,
    })),
  }
  const boxes = [0.5, 0.5, 0.9].map((confidence, measure) => ({
    measure,
    left: measure * 100,
    top: 0,
    right: measure * 100 + 100,
    bottom: 100,
    confidence,
  }))
  const layout = { pages: [{ width: 300, height: 100, measures: boxes }] }
  // The library as the version before stored it: the second measure was
  // passed as right, in a store of its own.
  await page.addInitScript(
    ({ read, layout }) => {
      const request = indexedDB.open('gakufu', 2)
      request.onupgradeneeded = () => {
        for (const name of ['scores', 'sources', 'checked']) {
          request.result.createObjectStore(name, { keyPath: 'id' })
        }
        const { transaction } = request
        const { id, title } = read
        transaction
          ?.objectStore('scores')
          .put({ id, title, updated: 1, score: read })
        transaction
          ?.objectStore('sources')
          .put({ id, pages: [new Blob(['page'])], layout })
        transaction?.objectStore('checked').put({ id, measures: [1] })
      }
      request.onsuccess = () => request.result.close()
    },
    { read, layout },
  )
  await page.goto(address)
  await page.getByRole('link', { name: new RegExp(score.title) }).click()
  await page.locator('.systems svg').first().waitFor()
  await page.keyboard.press('!')
  assert.deepEqual(await checkLines(page), [
    'Measure 1: the import was unsure of these notes.',
  ])
  assert.equal(await page.locator('.source-page > .unsure').count(), 1)
  const stores = await page.evaluate(
    () =>
      new Promise<string[]>((resolve) => {
        const request = indexedDB.open('gakufu')
        request.onsuccess = () => {
          resolve([...request.result.objectStoreNames])
          request.result.close()
        }
      }),
  )
  assert.deepEqual(stores, ['lists', 'reports', 'scores', 'sources'])
  assert.deepEqual(errors, [])
})
