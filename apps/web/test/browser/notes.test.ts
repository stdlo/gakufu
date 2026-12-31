// Changing notes with keys and with the mouse, the menus, and Help.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  newScore,
  odeToJoy,
  scoreToFile,
  toggleHairpin,
  type Event,
  type Score,
  type Step,
} from '@gakufu/core'
import type { Page } from 'playwright'
import { accompaniment } from '../../../../packages/core/test/accompaniment.ts'
import { pageXml } from '../../../../packages/core/test/pageAsRead.ts'
import type { Command, Place } from '../../src/command.ts'
import { COMMANDS } from '../../src/commands.ts'
import { MODE_WORD, type ModeName } from '../../src/editor.ts'
import { commandOn, isOffered, keysOf, type Where } from '../../src/lookup.ts'
import { address, newContext } from './app.ts'
import { FOUR_LINES, FOUR_ISSUES } from './fourIssues.ts'
import { drawings, laidOut } from './laidOut.ts'
import { savedScore } from './savedScore.ts'
import { inTrash, openTrash } from './trash.ts'
import {
  chooseIn,
  EMPTY_STAVES,
  firstLine,
  firstVoice,
  linkTo,
  melodyIn,
  microphoneByTheSpeakers,
  newPianoScore,
  newRecorderScore,
  openApp,
  openFrom,
  openPanel,
  openLink,
  openOptions,
  openSample,
  openVersesAsText,
  pianoNoted,
  pianoNotes,
  staffMeasures,
  startFromMicrophone,
  switchPiano,
  unfoldKeys,
  versesBox,
} from './editorPage.ts'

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
  const piano = page.getByRole('group', { name: 'Piano keys' })
  assert.equal(await piano.count(), 0)
  await switchPiano(page)
  await piano.getByRole('button', { name: 'G5', exact: true }).click()
  await piano
    .getByRole('button', { name: 'F♯5' })
    .click({ position: { x: 9, y: 9 } })
  const events = firstVoice(await savedScore(page, 'Clicked'), 0)
  assert.deepEqual(
    events?.slice(0, 2).map(({ notes }) => notes.map((n) => n.step + n.alter)),
    [['G0'], ['F1']],
  )
  await switchPiano(page)
  assert.equal(await piano.count(), 0)
  assert.deepEqual(errors, [])
})

test('the piano keys are shown in every mode, View too, light what is selected or sounds, and write a note once the score is edited', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const piano = page.getByRole('group', { name: 'Piano keys' })
  const key = (name: string) => piano.getByRole('button', { name, exact: true })
  const lit = () =>
    piano
      .locator('[data-lit]')
      .evaluateAll((keys) => keys.map((one) => one.getAttribute('aria-label')))
  await switchPiano(page)
  await page.keyboard.press('Home')
  for (let more = 0; more < 3; more += 1) {
    await page.keyboard.press('Shift+ArrowRight')
  }
  assert.deepEqual(await lit(), ['E4', 'F4', 'G4'])

  // While the score plays, the left hand's chord is lit with the melody.
  await page.keyboard.press('Space')
  await piano.locator('[data-lit][data-midi="48"]').waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Play' }).waitFor()

  // A key writes nothing while viewing. Once editing it goes to Notes by itself,
  // and writes over the note the cursor is on, the last that was selected.
  await key('A4').click()
  await page.keyboard.press('e')
  await piano.waitFor()
  const melody = (score: Score) =>
    firstVoice(score, 0)?.map(({ notes }) => notes.map((n) => n.step).join())
  assert.deepEqual(melody(await savedScore(page, 'Ode to Joy')), [
    ...['E', 'E', 'F', 'G'],
  ])
  await key('A4').click()
  await page
    .locator('.status')
    .getByText('Notes is on: the piano’s keys write. Esc ends it.')
    .waitFor()
  assert.deepEqual(melody(await savedScore(page, 'Ode to Joy')), [
    ...['E', 'E', 'F', 'A'],
  ])
  await page.keyboard.press('z')
  await piano.waitFor()
  await switchPiano(page)
  assert.equal(await piano.count(), 0)
  assert.deepEqual(errors, [])
})

test('a piano key only sounds while viewing, nor changes a score from a link, and from any mode of editing it goes to Notes', async () => {
  const { page, errors } = await openApp(pianoNoted)
  await openSample(page, 'Ode to Joy')
  await switchPiano(page)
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
  assert.deepEqual(
    (await savedScore(page, 'Ode to Joy')).parts,
    odeToJoy().parts,
  )

  await page.keyboard.press('e')
  const mode = page.locator('.status .mode')
  for (const [name, key] of [
    ['Fingers', '#'],
    ['Lyrics', 'w'],
    ['Chords', 'q'],
    ['Measures', 'm'],
  ] as const) {
    await page.keyboard.press(key)
    assert.equal(await mode.textContent(), name)
    await page
      .getByRole('group', { name: 'Piano keys' })
      .getByRole('button', { name: 'A4', exact: true })
      .click()
    assert.equal(await mode.textContent(), 'Notes', name)
    await page.keyboard.press('Escape')
  }

  // The words as text have the room under the score to themselves.
  await openVersesAsText(page)
  await versesBox(page).waitFor()
  assert.equal(await page.getByRole('group', { name: 'Piano keys' }).count(), 0)

  const linked = await openLink(linkTo(odeToJoy()))
  await linked.page.evaluate(pianoNoted)
  await linked.page.locator('.systems svg').first().waitFor()
  await switchPiano(linked.page)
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
  await switchPiano(page)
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
  await switchPiano(page)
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
  await page.getByRole('button', { name: 'Start' }).waitFor()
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
  const { melody } = await firstLine(page)
  const [first, fourth] = [melody[0], melody[3]]
  assert.ok(first && fourth)
  await page.mouse.move(first.x, first.y)
  await page.mouse.down()
  await page.mouse.move(fourth.x, fourth.y, { steps: 8 })
  await page.mouse.up()
  const paste = page.getByRole('button', { name: 'Paste', exact: true })
  assert.equal(await paste.getAttribute('aria-disabled'), 'true')
  assert.match(
    (await paste.getAttribute('title')) ?? '',
    /Nothing copied\. Select notes/,
  )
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
  await page.locator('.systems .vf-notehead').first().click({ force: true })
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
  await page.keyboard.press('Control+b')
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
  for (const key of ['p', 'e']) await page.keyboard.press(key)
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
  await openOptions(page)
  await unfoldKeys(page)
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
  await openOptions(page)
  await unfoldKeys(page)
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
  await page.locator('.systems .vf-notehead').first().click({ force: true })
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

test('the switch in Options has Ctrl+R redo, and off it is the browser’s own key', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  // Whether the press is left to the browser.
  const isLeft = async () => {
    const event = await page.evaluateHandle(() => {
      const pressed: { last?: KeyboardEvent } = {}
      window.addEventListener('keydown', (key) => (pressed.last = key))
      return pressed
    })
    await page.keyboard.press('Control+r')
    return event.evaluate(({ last }) => last?.defaultPrevented === false)
  }
  for (const key of ['e', 'ArrowDown', 'u']) await page.keyboard.press(key)
  assert.equal(await isLeft(), true)
  assert.equal((await melodyIn(page, 0))[0], 'E4')
  await openOptions(page)
  await unfoldKeys(page)
  await page.getByRole('checkbox', { name: 'Ctrl+R redoes' }).check()
  await page.keyboard.press('Escape')
  assert.equal(await isLeft(), false)
  assert.equal((await melodyIn(page, 0))[0], 'D4')
  assert.deepEqual(errors, [])
})

type Head = { x: number; y: number }

// Where the head of each note is on the page now, from left to right.
function headsNow(page: Page): Promise<Head[]> {
  return page.locator('.systems .vf-notehead').evaluateAll((heads) =>
    heads
      // VexFlow draws a rest as a head too.
      .filter((head) => /^[\ue0a2-\ue0a4]/.test(head.textContent))
      .map((head) => head.getBoundingClientRect())
      .map(({ x, y }) => ({ x, y }))
      .toSorted((a, b) => a.x - b.x),
  )
}

// The same once what slides has got there.
async function headsOf(page: Page): Promise<Head[]> {
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map(({ finished }) => finished)),
  )
  return headsNow(page)
}

function assertSamePlaces(now: Head[], before: Head[]): void {
  assert.equal(now.length, before.length)
  before.forEach(({ x, y }, index) => {
    const at = now[index]
    assert.ok(at)
    assert.ok(Math.abs(at.x - x) < 1 && Math.abs(at.y - y) < 1, `${index}`)
  })
}

test('notes written move none before them, however short they are, and stand clear of each other', async () => {
  const { page, errors } = await openApp()
  await newRecorderScore(page, 'Still', 8)
  let before: Head[] = []
  // Quarters, a measure of sixteenths, and quarters again.
  for (const [length, letters] of [
    ['5', 'gabc'],
    ['3', 'dcbagabcdcbagabc'],
    ['5', 'gabc'],
  ] as const) {
    await page.keyboard.press(length)
    for (const letter of letters) {
      await page.keyboard.press(letter)
      const heads = await headsOf(page)
      assertSamePlaces(heads.slice(0, -1), before)
      const last = heads.at(-1)
      const previous = before.at(-1)
      assert.ok(last)
      if (previous) assert.ok(last.x - previous.x > 16)
      before = heads
    }
  }
  assert.deepEqual(errors, [])
})

// A new score with notes written close together at the start of its first line,
// which a line that is laid out anew has further apart or closer.
async function writtenOnLine(page: Page, title: string): Promise<Head[]> {
  await newRecorderScore(page, title, 16)
  for (const key of '4gabcdcba5g') await page.keyboard.press(key)
  return headsOf(page)
}

test('leaving Notes for another mode or for viewing moves no note, and the line is laid out anew once writing goes on on another', async () => {
  const { page, errors } = await openApp()
  const before = await writtenOnLine(page, 'Left')
  for (const key of ['Escape', 'm', 'Escape', 'w', 'Escape', '#', 'Escape']) {
    await page.keyboard.press(key)
    assertSamePlaces(await headsOf(page), before)
  }
  for (const key of ['z', 'e', '$', 'n']) await page.keyboard.press(key)
  assertSamePlaces(await headsOf(page), before)
  // What slides is held at its start, to be looked at.
  await page.evaluate(() => {
    const animate = Element.prototype.animate
    Element.prototype.animate = function (...given) {
      const animation = animate.apply(this, given)
      animation.pause()
      return animation
    }
  })
  const isWritten = (heads: Head[]) => heads.length === before.length + 1
  await page.keyboard.press('g')
  const start = await headsNow(page)
  assert.ok(isWritten(start))
  await page.evaluate(() => {
    for (const animation of document.getAnimations()) animation.finish()
  })
  const after = await headsNow(page)
  const onLine = ({ y }: Head) => Math.abs(y - (before[0]?.y ?? 0)) < 60
  assertSamePlaces(start.filter(onLine), before)
  const [to, from] = [after.filter(onLine).at(-1), before.at(-1)]
  assert.ok(to && from && Math.abs(to.x - from.x) > 4)
  assert.deepEqual(errors, [])
})

test('a line that was written on is laid out anew at once with less motion', async () => {
  const { page, errors } = await openApp()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await writtenOnLine(page, 'At once')
  for (const key of ['Escape', '$', 'n', 'g']) await page.keyboard.press(key)
  assert.equal(await page.evaluate(() => document.getAnimations().length), 0)
  assert.deepEqual(errors, [])
})

// Opens the score that is open again, as the library does.
async function openAgain(page: Page, title: string): Promise<void> {
  await savedScore(page, title)
  await page.reload()
  await page.locator('.systems .vf-notehead').first().waitFor()
}

test('a line kept still after Notes is left has a change of its notes in Normal where they stand, and is printed as when the score is opened again', async () => {
  const { page, errors } = await openApp()
  const before = await writtenOnLine(page, 'Changed')
  for (const key of ['Escape', 'Shift+K']) await page.keyboard.press(key)
  const raised = await headsOf(page)
  assertSamePlaces(raised.slice(0, -1), before.slice(0, -1))
  const [to, from] = [raised.at(-1), before.at(-1)]
  assert.ok(to && from && to.y < from.y - 1 && Math.abs(to.x - from.x) < 1)
  const printed = () =>
    page.evaluate(() => {
      window.dispatchEvent(new Event('beforeprint'))
      const paper = document.querySelector('.printed')?.innerHTML
      return paper?.replaceAll(/ id="[^"]*"/g, '')
    })
  const print = await printed()
  assert.ok(print?.includes('vf-notehead'))
  await openAgain(page, 'Changed')
  assert.equal(await printed(), print)
  assert.deepEqual(errors, [])
})

test('a line kept still after Notes is left is laid out as when the score is opened again once one of its measures is deleted', async () => {
  const { page, errors } = await openApp()
  await writtenOnLine(page, 'Shorter')
  for (const key of 'abcdef') await page.keyboard.press(key)
  for (const key of ['Escape', 'Home', 'Control+Backspace']) {
    await page.keyboard.press(key)
  }
  const deleted = await headsOf(page)
  assert.equal(deleted.length, 7)
  await openAgain(page, 'Shorter')
  assertSamePlaces(await headsOf(page), deleted)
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

test('in Notes a click on the head of a note selects it, one letter writes over it, and a click beside the heads still writes', async () => {
  const { page, errors } = await openApp()
  await page.setViewportSize({ width: 1440, height: 900 })
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  await page.keyboard.press('n')
  const { melody } = await firstLine(page)
  const [, second, third] = melody
  assert.ok(second && third)
  const before = await melodyIn(page, 0)
  await page.mouse.move(second.x, second.y)
  assert.equal(await page.locator('.ghost').isVisible(), false)
  await page.mouse.click(second.x, second.y)
  assert.deepEqual(await melodyIn(page, 0), before)
  assert.equal(await page.locator('.overlay .selected').count(), 1)
  await page.keyboard.press('a')
  assert.deepEqual(await melodyIn(page, 0), ['E4', 'A4', 'F4', 'G4'])
  // Four steps over the third note, on its beat.
  const step = await staffStep(page)
  await page.mouse.move(third.x, third.y - 4 * step)
  await page.locator('.ghost').waitFor()
  await page.mouse.click(third.x, third.y - 4 * step)
  assert.deepEqual(await melodyIn(page, 0), ['E4', 'A4', 'C5', 'G4'])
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

test('the Measure menu adds a measure, sets the key from the selected measure and deletes it', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const saved = async () => {
    const { measures } = await savedScore(page, 'Ode to Joy')
    return { count: measures.length, sharps: measures[0]?.key.fifths }
  }
  assert.deepEqual(await saved(), { count: 16, sharps: 0 })
  const menu = page.getByRole('dialog', { name: 'Measure' })
  await chooseIn(page, 'Measure', 'Add after')
  assert.deepEqual(await saved(), { count: 17, sharps: 0 })

  await chooseIn(page, 'Measure', 'Key', 'G major, E minor')
  await menu.waitFor({ state: 'hidden' })
  assert.deepEqual(await saved(), { count: 17, sharps: 1 })

  await chooseIn(page, 'Measure', 'Delete')
  assert.deepEqual(await saved(), { count: 16, sharps: 1 })
  assert.deepEqual(errors, [])
})

test('a mark is found in the Marks menu, seen on the music, and put on or left, with the keyboard alone', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const menu = page.getByRole('dialog', { name: 'Marks' })
  // The signs drawn, which are letters of the music font.
  const signs = page.locator('.systems')
  const plain = await signs.textContent()
  const open = async () => {
    await page.getByRole('button', { name: 'Marks', exact: true }).focus()
    await page.keyboard.press('Enter')
    await menu.waitFor()
  }

  // What is typed is found by another word for it, and is on the music while it
  // is looked at. Escape leaves the music as it was.
  await open()
  await page.keyboard.type('short')
  const found = menu.getByRole('option').first()
  assert.equal(await found.locator('.title').textContent(), 'Staccato')
  assert.equal(await found.locator('code').textContent(), ':staccato')
  await page.waitForFunction(
    (plain) => document.querySelector('.systems')?.textContent !== plain,
    plain,
  )
  const articulated = async () => {
    const score = await savedScore(page, 'Ode to Joy')
    return firstVoice(score, 0)?.[0]?.articulations
  }
  assert.equal(await articulated(), undefined)
  await page.keyboard.press('Escape')
  await menu.waitFor({ state: 'hidden' })
  await page.waitForFunction(
    (plain) => document.querySelector('.systems')?.textContent === plain,
    plain,
  )

  // The arrows go over the pictures, and Enter puts one on. It looks on when the
  // menu is opened again, and a second press takes it off.
  await open()
  await page.keyboard.press('ArrowDown')
  const looked = menu.locator('.looked')
  assert.match((await looked.textContent()) ?? '', /^Staccato/)
  await page.keyboard.press('ArrowRight')
  assert.match((await looked.textContent()) ?? '', /^Accent/)
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Enter')
  await menu.waitFor({ state: 'hidden' })
  assert.deepEqual(await articulated(), ['staccato'])
  await openFrom(page, 'Marks')
  const staccato = menu.getByRole('option', { name: 'Staccato', exact: true })
  assert.equal(await staccato.getAttribute('aria-checked'), 'true')
  await staccato.click()
  assert.equal(await articulated(), undefined)
  assert.deepEqual(errors, [])
})

test('grace notes are pressed as a picture of them, and what is asked goes back with Escape', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const menu = page.getByRole('dialog', { name: 'Marks' })
  await chooseIn(page, 'Marks', 'Grace notes')
  await menu.getByRole('button', { name: 'Back' }).waitFor()
  await page.keyboard.press('Escape')
  await menu.getByRole('option', { name: 'Trill', exact: true }).waitFor()
  await menu.getByRole('option', { name: 'Grace notes', exact: true }).click()
  await menu.getByRole('option', { name: 'From a step above' }).click()
  await menu.waitFor({ state: 'hidden' })
  const [first] = firstVoice(await savedScore(page, 'Ode to Joy'), 0) ?? []
  assert.deepEqual(first?.grace, {
    pitches: [{ step: 'F', alter: 0, octave: 4 }],
    slashed: true,
  })
  assert.deepEqual(errors, [])
})

test('a menu opened from the foot of the page stands whole over its button', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  await page.locator('.systems .vf-notehead').first().click({ force: true })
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
  const menu = page.getByRole('tabpanel', { name: 'This score' })
  await openFrom(page, 'Options')
  const download = page.waitForEvent('download')
  await menu.getByRole('button', { name: 'Export MusicXML' }).click()
  assert.equal((await download).suggestedFilename(), 'Ode to Joy.musicxml')

  // The panel is still open after an export, for what is done next.
  const title = menu.getByRole('textbox', { name: 'Title' })
  assert.equal(await title.inputValue(), 'Ode to Joy')
  // Nothing is typed there to be lost: a press says why, with the button that
  // goes on.
  assert.equal(await title.isEditable(), false)
  await title.click()
  const options = page.getByRole('dialog', { name: 'Options' })
  await options.getByRole('status').getByText('Viewing. E to edit.').waitFor()
  await options.locator('.offer').getByRole('button').click()
  await title.fill('Ode')
  await title.press('Enter')
  await page
    .getByRole('heading', { name: 'Ode', exact: true })
    .first()
    .waitFor()
  // A score always has a title, and need not say who composed it. What is
  // typed is taken as its field is left.
  await title.fill('')
  await menu.getByRole('textbox', { name: 'Composer' }).fill('')
  assert.equal(await title.inputValue(), 'Ode')
  await options
    .getByRole('status')
    .getByText('A score needs a title.')
    .waitFor()
  await page.keyboard.press('Escape')
  assert.equal((await savedScore(page, 'Ode')).composer, undefined)
  assert.deepEqual(errors, [])
})

test('what is still being typed in Options is taken before one of its buttons acts, before a copy is saved, as a press outside closes it, and before the browser goes back or loads the page again', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const menu = page.getByRole('tabpanel', { name: 'This score' })
  await openFrom(page, 'Options')
  const title = menu.getByRole('textbox', { name: 'Title' })
  const file = async (save: () => Promise<void>) => {
    const download = page.waitForEvent('download')
    await save()
    return (await download).suggestedFilename()
  }
  await title.fill('One')
  const midi = menu.getByRole('button', { name: 'Export MIDI' })
  assert.equal(await file(() => midi.click()), 'One.mid')
  await title.fill('Two')
  const copy = () => page.keyboard.press('Control+s')
  assert.equal(await file(copy), 'Two.gakufu')

  await title.fill('Outside')
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 }
  await page.mouse.click(width / 4, height - 60)
  await title.waitFor({ state: 'hidden' })
  assert.equal(await page.title(), 'Outside · Gakufu')
  await openFrom(page, 'Options')

  await title.fill('Three')
  await page.reload()
  await page.locator('.systems svg').first().waitFor()
  assert.equal(await page.title(), 'Three · Gakufu')
  await page.keyboard.press('e')
  await openFrom(page, 'Options')
  await title.fill('Four')
  await page.goBack()
  await page.getByRole('link', { name: /^Four/ }).waitFor()
  assert.deepEqual(errors, [])
})

test('a tempo that is none is refused with why, the field has the score’s again, and the button that was pressed does nothing', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  await openFrom(page, 'Options')
  const options = page.getByRole('dialog', { name: 'Options' })
  const tempo = options.getByRole('textbox', { name: 'Tempo' })
  const said = options.getByRole('status')
  await tempo.fill('zzz')
  await tempo.press('Enter')
  await said
    .getByText('“zzz” is no tempo. Type beats a minute, or a word such as')
    .waitFor()
  assert.equal(await tempo.inputValue(), '108')

  await tempo.fill('5000')
  await options.getByRole('button', { name: 'Duplicate' }).click()
  await said.getByText('A tempo is a number of beats a minute').waitFor()
  assert.equal(await tempo.inputValue(), '108')
  assert.equal(await page.title(), 'Ode to Joy · Gakufu')
  assert.deepEqual(errors, [])
})

test('text of several lines is typed in This score and stands over the music, on paper too, and under it from the typed line', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const menu = page.getByRole('tabpanel', { name: 'This score' })
  await openFrom(page, 'Options')
  await menu.getByText('Layout', { exact: true }).click()
  const field = menu.getByRole('textbox', { name: 'Text above the music' })
  await field.fill('In the keys of B♭ and B.')
  // Enter starts a new line in it.
  await field.press('End')
  await field.press('Enter')
  await field.pressSequentially('Slowly at first.')
  await page.keyboard.press('Escape')
  await page.keyboard.press(':')
  await page.keyboard.type('below Then faster.')
  await page.keyboard.press('Enter')
  const over = page.getByRole('paragraph').filter({ hasText: 'In the keys' })
  const under = page.getByRole('paragraph').filter({ hasText: 'Then faster.' })
  for (const media of ['screen', 'print'] as const) {
    await page.emulateMedia({ media })
    const music = await page
      .locator(media === 'print' ? '.printed' : '.music')
      .boundingBox()
    const above = await over.boundingBox()
    const below = await under.boundingBox()
    assert.ok(music && above && below, media)
    assert.ok(above.y + above.height <= music.y, media)
    assert.ok(below.y >= music.y + music.height, media)
    // Two lines are higher than one.
    assert.ok(above.height > 1.5 * below.height, media)
  }
  const { textAbove } = await savedScore(page, 'Ode to Joy')
  assert.equal(textAbove, 'In the keys of B♭ and B.\nSlowly at first.')
  assert.deepEqual(errors, [])
})

test('Help opens from the library and from a score, starts with the first things, and its search finds a thing with its key, its button, and its typed word side by side', async () => {
  const { page, errors } = await openApp()
  const help = page.getByRole('dialog', { name: 'Help' })
  await page.getByRole('button', { name: 'Help', exact: true }).click()
  await help.getByRole('heading', { name: 'First things' }).waitFor()
  assert.equal(await help.locator('ol.help-rows > li').count(), 24)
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
    ['Fermata', 'Shift+Y', '“Marks” on the editing bar', ':fermata'],
  ])
  await search.fill('key from')
  assert.deepEqual(await told(), [
    ['Key from here', '“Measure” on the editing bar', ':key …'],
  ])
  // What is called by the word comes before the rest of its kind.
  await search.fill('copy')
  assert.deepEqual(await told(), [
    ['Copy', 'Ctrl+C', 'bar that a click on the music opens'],
    ['Save a copy', 'Ctrl+S', '“This score” in Options'],
    ['Duplicate', '“This score” in Options'],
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
// each button and picture, and the words of each choice.
async function inTheMenu(page: Page, name: string): Promise<string[]> {
  if (name === 'Transpose') await openPanel(page, name)
  else await openFrom(page, name)
  const folded = page.getByRole('option', { name: /^\d+ more$/ })
  while (await folded.first().isVisible()) await folded.first().click()
  const held = await page
    .locator('[popover]:popover-open :is(button, option, label, [role=option])')
    .evaluateAll((all) =>
      all.map((one) => (one as HTMLElement).title || (one.textContent ?? '')),
    )
  await page.keyboard.press('Escape')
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

test('every command the table gives a button has it on the screen: on the top and editing bars and in the menus in every mode that offers it, and where a click on the music opens them in one that does', async () => {
  const { page, errors } = await openApp()
  // The menu that holds the commands of each place that has one.
  const menuOf: Partial<Record<Place, string>> = {
    more: 'More',
    measure: 'Measure',
    score: 'Options',
    marks: 'Marks',
    rests: 'Rests',
    transpose: 'Transpose',
    help: 'Help',
  }
  const menus = Object.values(menuOf).filter((menu) => menu !== 'Rests')
  const editing: [ModeName, string[]][] = [
    ['normal', ['e']],
    ['notes', ['n']],
    ['fingers', ['Escape', '#']],
    ['lyrics', ['Escape', 'w']],
    ['chords', ['Escape', 'q']],
    ['measures', ['Escape', 'm']],
  ]
  const ONLY_SOME =
    /^(Piano staves|Recorder|Line breaks: as printed|Original pages|Remove original pages)/
  const missing: string[] = []
  for (const instrument of ['piano', 'guitar', 'recorder'] as const) {
    const ofInstrument = `${instrument[0]?.toUpperCase()}${instrument.slice(1)}`
    if (instrument === 'piano') await openSample(page, 'Ode to Joy')
    if (instrument === 'guitar') await openSample(page, 'Study in A minor')
    if (instrument === 'recorder') {
      await newRecorderScore(page, 'Whistled')
      await page.keyboard.press('z')
    }
    // While viewing, the screen keeps to the top bar and Options.
    const viewing = await onTheBars(page)
    assert.deepEqual(viewing.openers, ['Help', 'Options'])
    const held = new Map<string, string[]>()
    const underTheScore = new Set<string>()
    for (const [mode, keys] of editing) {
      for (const key of keys) await page.keyboard.press(key)
      assert.equal(
        await page.locator('.status .mode').textContent(),
        MODE_WORD[mode],
      )
      const where = { mode, instrument }
      // A click on the music opens the bar that does to it what keys do.
      const note = page.locator('.systems .vf-notehead').first()
      await note.click({ force: true })
      // A menu holds the same whatever the mode, so each is read once, and
      // its button looked for in every mode.
      if (mode === 'normal') {
        held.set('Rests', await inTheMenu(page, 'Rests'))
        for (const menu of menus) held.set(menu, await inTheMenu(page, menu))
        await note.click({ force: true })
      }
      const { hints, openers } = await onTheBars(page)
      openers.push('Transpose')
      for (const command of COMMANDS) {
        const { button, title, oneOf, name } = command
        if (!button || !isOffered(command, where)) continue
        if (isTakenOver(command, where)) continue
        // A part is changed to the instruments that it is not for.
        if (command.id === `instrument-${instrument}`) continue
        // What only some scores have is on the screen for those alone.
        if (ONLY_SOME.test(title) && !title.startsWith(ofInstrument)) continue
        const onBar = hints.some((hint) => hint.startsWith(title))
        if (button === 'under' && onBar) underTheScore.add(title)
        if (button === 'top' || button === 'edit') {
          if (!onBar) missing.push(`${title}, in ${mode} on a ${instrument}`)
        }
        const menu = menuOf[button]
        if (!menu) continue
        // A choice is listed by its name, or by what its title says after
        // the name of what is chosen, and in a menu of pictures under the
        // question that it answers.
        const words = name ?? (oneOf ? title.slice(oneOf.length + 2) : title)
        const isHeld = held
          .get(menu)
          ?.some(
            (hint) =>
              hint.startsWith(title) ||
              hint === oneOf ||
              hint.toLowerCase() === words.toLowerCase(),
          )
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
        missing.push(`${command.title}, at a click on a ${instrument}`)
      }
    }
    await page.getByRole('link', { name: 'Back to the library' }).click()
  }
  assert.deepEqual(missing, [])
  assert.deepEqual(errors, [])
})

// What the list of issues says, line by line.
function issueLines(page: Page): Promise<string[]> {
  return page
    .locator('.issues .issue-line')
    .evaluateAll((lines) =>
      lines.map((line) => line.lastChild?.textContent ?? ''),
    )
}

test('a score with four issues is walked down to none by its keys, each said and counted', async () => {
  const { page, errors } = await openApp()
  await page.locator('input[type=file]').setInputFiles(FOUR_ISSUES)
  await page.locator('.systems svg').first().waitFor()
  // The way in says how many there are, and each has a tag on the page that
  // says its kind, and the whole of it to whoever points at it.
  const wayIn = page.locator('.bar.top').getByRole('button', {
    name: '4 issues',
  })
  await wayIn.waitFor()
  const tags = page.locator('.overlay .issue-tag')
  assert.deepEqual(await tags.allTextContents(), [
    'short',
    'long',
    'low',
    'jump',
  ])
  assert.deepEqual(
    await page
      .locator('.overlay .issue-mark')
      .evaluateAll((marks) => marks.map((mark) => (mark as HTMLElement).title)),
    FOUR_LINES,
  )
  await page.keyboard.press('!')
  assert.deepEqual(await issueLines(page), FOUR_LINES)

  const said = page.locator('.status .notice')
  const place = page.locator('.status .issue')
  await page.keyboard.press('F8')
  assert.equal(await said.textContent(), 'Issue 1 of 4.')
  assert.equal(await place.textContent(), FOUR_LINES[0])
  await page.keyboard.press('e')
  await page.keyboard.press('F8')
  assert.equal(
    await said.textContent(),
    'Issue 2 of 4. Enter: fine as written.',
  )
  await page.keyboard.press('Shift+F8')
  await page.keyboard.press('Enter')
  assert.equal(await said.textContent(), '3 issues left.')
  assert.equal(await place.textContent(), FOUR_LINES[1])
  assert.deepEqual(await issueLines(page), FOUR_LINES.slice(1))
  await page
    .locator('.bar.top')
    .getByRole('button', { name: '3 issues' })
    .waitFor()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  assert.equal(await said.textContent(), '1 issue left.')
  await page.keyboard.press('Enter')
  assert.equal(await said.textContent(), 'No issues.')
  assert.equal(await tags.count(), 0)
  assert.equal(await page.locator('.bar.top .issue-count').count(), 0)
  await page
    .getByLabel('Issues', { exact: true })
    .getByText('No issues.')
    .waitFor()
  await page.keyboard.press('F8')
  assert.equal(await said.textContent(), 'No issues.')

  // Each was one step, which Undo takes back with its mark.
  await page.keyboard.press('u')
  assert.deepEqual(await issueLines(page), FOUR_LINES.slice(3))
  assert.deepEqual(await tags.allTextContents(), ['jump'])
  assert.deepEqual(errors, [])
})

test('the import report is a way in to the list, and a press on a line goes to its measure with what can be done, which a press does while viewing too', async () => {
  const { page, errors } = await openApp()
  await page.locator('input[type=file]').setInputFiles(FOUR_ISSUES)
  await page.locator('.systems svg').first().waitFor()
  const report = page.getByLabel('Import report')
  // The count is said once, in the top bar.
  assert.equal(await page.getByText('4 issues').count(), 1)
  await report.getByRole('button', { name: 'Show issues' }).click()
  const list = page.getByLabel('Issues', { exact: true })
  await list.getByRole('button', { name: /Measure 4: 5 beats/ }).click()
  assert.equal(
    await page.locator('.status .issue').textContent(),
    FOUR_LINES[1],
  )
  // While viewing, a fix does what it says and turns editing on.
  await list.getByRole('button', { name: /Measure 2: 3 beats/ }).click()
  await list.getByRole('button', { name: 'Fill with rests' }).click()
  assert.deepEqual(await issueLines(page), FOUR_LINES.slice(1))
  assert.equal(await page.locator('.status .mode').textContent(), 'Normal')
  await page
    .getByRole('toolbar', { name: 'Editing' })
    .getByRole('button', { name: 'Undo' })
    .waitFor()
  assert.equal(
    await page.locator('.status .notice').textContent(),
    '3 issues left.',
  )
  await page.keyboard.press('u')
  assert.deepEqual(await issueLines(page), FOUR_LINES)
  assert.deepEqual(errors, [])
})

test('groups with no figure and a time signature read wrong are each put right with one press in the list', async () => {
  const { page, errors } = await openApp()
  const sixes = { right: '(ssssss) q h', left: 'w' }
  const three = { right: 'qqq', left: 'h.' }
  await page.locator('input[type=file]').setInputFiles({
    name: 'Exercises.musicxml',
    mimeType: 'application/xml',
    buffer: Buffer.from(
      pageXml(
        { time: '4/4', right: 'w', left: 'w' },
        sixes,
        sixes,
        { ...three, time: '2/4' },
        three,
        three,
      ),
    ),
  })
  await page.locator('.systems svg').first().waitFor()
  for (const key of ['!', 'e']) await page.keyboard.press(key)
  const wrongTime = 'Measures 4 to 6: all have 3 beats, not 2/4.'
  assert.deepEqual(await issueLines(page), [
    'Measures 2 to 3, right hand: 4.5 beats, not 4.',
    wrongTime,
  ])
  const list = page.getByLabel('Issues', { exact: true })
  await list.getByRole('button', { name: /Measures 2 to 3/ }).click()
  await list.getByRole('button', { name: 'Six to a beat' }).click()
  assert.deepEqual(await issueLines(page), [wrongTime])
  const tags = page.locator('.overlay .issue-tag')
  assert.deepEqual([...new Set(await tags.allTextContents())], ['time'])
  await list.getByRole('button', { name: /Measures 4 to 6/ }).click()
  await list.getByRole('button', { name: 'Make it 3/4' }).click()
  await list.getByText('No issues.').waitFor()
  assert.equal(await tags.count(), 0)
  await page.keyboard.press('u')
  assert.deepEqual(await issueLines(page), [wrongTime])
  assert.deepEqual(errors, [])
})

test('while the words are typed as text the list stands clear of them, Enter there passes nothing, and what the list does keeps the words', async () => {
  const { page, errors } = await openApp()
  await page.locator('input[type=file]').setInputFiles(FOUR_ISSUES)
  await page.locator('.systems svg').first().waitFor()
  for (const key of ['!', 'e', 'w', 'Shift+Enter']) {
    await page.keyboard.press(key)
  }
  const words = versesBox(page)
  await words.fill('one')
  await page.keyboard.press('Enter')
  await page.keyboard.insertText('two')
  assert.equal((await issueLines(page)).length, 4)
  const list = page.getByLabel('Issues', { exact: true })
  const [panel, form] = await Promise.all([
    list.boundingBox(),
    page.locator('.verse-text').boundingBox(),
  ])
  assert.ok(panel && form && panel.y + panel.height <= form.y + 0.5)

  // With the focus outside the text, Enter keeps the words and that is all.
  await list.getByRole('heading', { name: 'Issues' }).click()
  await page.keyboard.press('Enter')
  assert.equal(await words.count(), 0)
  assert.equal((await issueLines(page)).length, 4)
  assert.equal(await page.locator('.status .notice').count(), 0)
  await page.keyboard.press('w')
  await page.keyboard.press('Shift+Enter')

  await list.getByRole('button', { name: /Measure 2: 3 beats/ }).click()
  await page.getByText('Issue 1 of 4.').waitFor()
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

// A piano score read from a page, with where its first three measures are
// on that page. The engine was unsure of the first two.
function readFromAPage() {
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
  return { read, layout }
}

test('a score read from pages before its unsure measures were kept in it has them marked when the library is next opened, but for those already passed', async () => {
  const context = await newContext()
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const { read, layout } = readFromAPage()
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
  await page.getByRole('link', { name: new RegExp(read.title) }).click()
  await page.locator('.systems svg').first().waitFor()
  await page.keyboard.press('!')
  assert.deepEqual(await issueLines(page), ['Measure 1: notes may be misread.'])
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
  assert.deepEqual(stores, [
    'besides',
    'bookBytes',
    'books',
    'listed',
    'lists',
    'marks',
    'noted',
    'pieces',
    'reports',
    'scores',
    'songs',
    'soundfonts',
    'sources',
  ])
  assert.deepEqual(errors, [])
})

// What each store of the library holds, by the name of the store.
type Library = Record<string, { id: string; [field: string]: unknown }[]>

// A page at the app's address with the library an earlier version of the app
// left: its stores and what each holds, each record of `sources` with one
// page of three bytes. The app has not started in it.
async function pageWithLibrary(
  version: number,
  library: Library,
): Promise<{ page: Page; errors: string[] }> {
  const context = await newContext()
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(new URL('icon.svg', address).href)
  await page.evaluate(
    ({ version, library }) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('gakufu', version)
        request.onupgradeneeded = () => {
          for (const [name, records] of Object.entries(library)) {
            const store = request.result.createObjectStore(name, {
              keyPath: 'id',
            })
            for (const record of records) {
              const bytes = new Uint8Array([1, 2, 3]).buffer
              const pages = [{ type: 'image/png', bytes }]
              store.put(name === 'sources' ? { ...record, pages } : record)
            }
          }
        }
        request.onsuccess = () => {
          request.result.close()
          resolve()
        }
        request.onerror = () => reject(request.error)
      }),
    { version, library },
  )
  return { page, errors }
}

// What of the library is empty where no book and no song was ever kept.
const NO_BOOKS_OR_SONGS = {
  besides: [],
  books: [],
  bookBytes: [],
  marks: [],
  pieces: [],
  songs: [],
}

// What the library has beside a score that has a scan: that this is to be
// synced.
const withScan = (id: string) => ({ besides: [{ id: `scan.${id}` }] })

// What the library holds now, with each page of `sources` as how many bytes
// it has, and what is beside the scores as its ids.
function libraryNow(page: Page): Promise<Library> {
  return page.evaluate(
    () =>
      new Promise<Library>((resolve, reject) => {
        const request = indexedDB.open('gakufu')
        request.onsuccess = () => {
          const database = request.result
          const names = [...database.objectStoreNames]
          const reading = database.transaction(names)
          const all = names.map((name) => reading.objectStore(name).getAll())
          reading.oncomplete = () => {
            const sized = (source: { pages: { bytes: ArrayBuffer }[] }) => ({
              ...source,
              pages: source.pages.map(({ bytes }) => bytes.byteLength),
            })
            const held = names.map((name, index) => {
              const records = all[index]?.result ?? []
              if (name === 'sources') return [name, records.map(sized)]
              return [
                name,
                name === 'besides'
                  ? records.map(({ id }) => ({ id }))
                  : records,
              ]
            })
            database.close()
            resolve(Object.fromEntries(held))
          }
          reading.onerror = () => reject(reading.error)
        }
        request.onerror = () => reject(request.error)
      }),
  )
}

test('a library that kept what an import left out, and no list of its scores, is listed, and its scores, its pages, and what was left out are as they were', async () => {
  const { read, layout } = readFromAPage()
  const { id, title } = read
  const deleted = Date.now()
  // In the order of their ids, as the library hands them over.
  const scores = [
    {
      id: 'gone',
      title: 'Gone',
      updated: 0,
      score: { ...read, id: 'gone', title: 'Gone' },
      deleted,
    },
    { id, title, updated: 1, score: read },
  ]
  const numbers = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]
  const credits = {
    what: 'Credits other than the composer',
    outcome: 'dropped',
    count: 1,
    firstMeasure: 0,
  }
  const reports = [{ id, numbers, items: [credits] }]
  const { page, errors } = await pageWithLibrary(3, {
    scores,
    sources: [{ id, layout }],
    reports,
  })
  await page.goto(address)
  const row = page.getByRole('listitem').filter({ hasText: title })
  await row.getByText('piano · 16 measures').waitFor()
  await openTrash(page)
  await inTrash(page, 'Gone').waitFor()
  assert.deepEqual(await libraryNow(page), {
    ...NO_BOOKS_OR_SONGS,
    ...withScan(id),
    listed: [
      {
        id: 'gone',
        title: 'Gone',
        updated: 0,
        instruments: ['piano'],
        measures: 16,
        deleted,
      },
      { id, title, updated: 1, instruments: ['piano'], measures: 16 },
    ],
    lists: [],
    noted: [],
    reports,
    scores,
    soundfonts: [],
    sources: [{ id, layout, pages: [3] }],
  })

  await row.getByRole('link').click()
  await page.locator('.systems svg').first().waitFor()
  await page.keyboard.press('!')
  const list = page.getByLabel('Issues', { exact: true })
  await list.getByText('Import report').click()
  await list.getByText('Credits other than the composer').waitFor()
  // Its page is there to be shown, and with no issues is not by itself.
  assert.equal(await page.locator('.source-page').count(), 0)
  await page.keyboard.press('Control+k')
  await page.keyboard.type('original pages show')
  await page.keyboard.press('Enter')
  await page.locator('.source-page').waitFor()
  assert.deepEqual(errors, [])
})

test('a library with its syllables held as they are now, and no list of its scores, is listed, the deleted one too, and its scores are as they were', async () => {
  const score = odeToJoy()
  const { id, title } = score
  const deleted = Date.now()
  const scores = [
    {
      id: 'gone',
      title: 'Gone',
      updated: 0,
      score: { ...score, id: 'gone', title: 'Gone' },
      deleted,
    },
    { id, title, updated: 1, score },
  ]
  const { page, errors } = await pageWithLibrary(4, {
    scores,
    sources: [],
    reports: [],
  })
  await page.goto(address)
  const row = page.getByRole('listitem').filter({ hasText: title })
  await row.getByText('piano · 16 measures').waitFor()
  await openTrash(page)
  await inTrash(page, 'Gone').waitFor()
  const listing = { instruments: ['piano'], measures: 16 }
  assert.deepEqual(await libraryNow(page), {
    ...NO_BOOKS_OR_SONGS,
    listed: [
      { id: 'gone', title: 'Gone', updated: 0, ...listing, deleted },
      { id, title, updated: 1, ...listing },
    ],
    lists: [],
    noted: [],
    reports: [],
    scores,
    soundfonts: [],
    sources: [],
  })
  assert.deepEqual(errors, [])
})

test('a library with lists, and scores from before grace notes, has the same lists and scores, each brought up to now', async () => {
  const score = odeToJoy()
  const { id, title } = score
  const listed = [
    { id, title, updated: 1, instruments: ['piano'], measures: 16 },
  ]
  const lists = [{ id: 'evening', name: 'Evening', scores: [id] }]
  const { page, errors } = await pageWithLibrary(6, {
    listed,
    lists,
    reports: [],
    scores: [{ id, title, updated: 1, score: { ...score, schemaVersion: 3 } }],
    sources: [],
  })
  await page.goto(address)
  await page.getByRole('link', { name: /Evening/ }).waitFor()
  assert.deepEqual(await libraryNow(page), {
    ...NO_BOOKS_OR_SONGS,
    listed,
    lists,
    noted: [],
    reports: [],
    scores: [{ id, title, updated: 1, score: { ...score, schemaVersion: 8 } }],
    soundfonts: [],
    sources: [],
  })
  assert.deepEqual(errors, [])
})

test('a library with lists, from before it noted what a place has of its scores, is as it was', async () => {
  const { read, layout } = readFromAPage()
  const { id, title } = read
  const deleted = Date.now()
  const listing = { updated: 1, instruments: ['piano'], measures: 16 }
  const gone = { id: 'gone', title: 'Gone' }
  const before = {
    listed: [
      { ...gone, ...listing, deleted },
      { id, title, ...listing },
    ],
    lists: [{ id: 'evening', name: 'Evening', scores: ['gone', id] }],
    reports: [{ id, numbers: [1, 2, 3], items: [] }],
    scores: [
      { ...gone, updated: 1, score: { ...read, ...gone }, deleted },
      { id, title, updated: 1, score: read },
    ],
  }
  const { page, errors } = await pageWithLibrary(7, {
    ...before,
    sources: [{ id, layout }],
  })
  await page.goto(address)
  await page
    .getByRole('link', { name: /Evening/ })
    .getByText('1 score')
    .waitFor()
  assert.deepEqual(await libraryNow(page), {
    ...NO_BOOKS_OR_SONGS,
    ...withScan(id),
    ...before,
    noted: [],
    soundfonts: [],
    sources: [{ id, layout, pages: [3] }],
  })
  assert.deepEqual(errors, [])
})

test('a library with what a place has of its scores, from before soundfonts were kept, is as it was', async () => {
  const { read, layout } = readFromAPage()
  const { id, title } = read
  const deleted = Date.now()
  const listing = { updated: 1, instruments: ['piano'], measures: 16 }
  const gone = { id: 'gone', title: 'Gone' }
  const before = {
    listed: [
      { ...gone, ...listing, deleted },
      { id, title, ...listing },
    ],
    lists: [{ id: 'evening', name: 'Evening', scores: ['gone', id] }],
    noted: [{ id, rev: 3, holds: 'a1' }],
    reports: [{ id, numbers: [1, 2, 3], items: [] }],
    scores: [
      { ...gone, updated: 1, score: { ...read, ...gone }, deleted },
      { id, title, updated: 1, score: read },
    ],
  }
  const { page, errors } = await pageWithLibrary(8, {
    ...before,
    sources: [{ id, layout }],
  })
  await page.goto(address)
  await page
    .getByRole('link', { name: /Evening/ })
    .getByText('1 score')
    .waitFor()
  assert.deepEqual(await libraryNow(page), {
    ...NO_BOOKS_OR_SONGS,
    ...withScan(id),
    ...before,
    soundfonts: [],
    sources: [{ id, layout, pages: [3] }],
  })
  assert.deepEqual(errors, [])
})

test('a library with soundfonts, and a score from before notes in parentheses, slashes, or measures compared with their page, has the score brought up to now, the deleted one too', async () => {
  const score = odeToJoy()
  const { id, title } = score
  const deleted = Date.now()
  const gone = { id: 'gone', title: 'Gone', updated: 1 }
  const kept = { id, title, updated: 1 }
  const listing = { instruments: ['piano'], measures: 16 }
  const scoresIn = (schemaVersion: number) => [
    {
      ...gone,
      score: { ...score, id: 'gone', title: 'Gone', schemaVersion },
      deleted,
    },
    { ...kept, score: { ...score, schemaVersion } },
  ]
  const others = {
    listed: [
      { ...gone, ...listing, deleted },
      { ...kept, ...listing },
    ],
    lists: [],
    noted: [{ id, rev: 3, holds: 'a1' }],
    reports: [],
    soundfonts: [],
    sources: [],
  }
  const before = [
    { library: 9, schemaVersion: 5 },
    { library: 10, schemaVersion: 6 },
    { library: 17, schemaVersion: 7, stores: NO_BOOKS_OR_SONGS },
  ]
  for (const { library, schemaVersion, stores } of before) {
    const { page, errors } = await pageWithLibrary(library, {
      ...stores,
      ...others,
      scores: scoresIn(schemaVersion),
    })
    await page.goto(address)
    await page.getByRole('link', { name: new RegExp(title) }).click()
    await page.locator('.systems svg').first().waitFor()
    assert.deepEqual(await libraryNow(page), {
      ...NO_BOOKS_OR_SONGS,
      ...others,
      scores: scoresIn(8),
    })
    assert.deepEqual(errors, [])
  }
})

test('a library that lists its scores, from before scores were put in lists, is as it was, and a list is made in it', async () => {
  const { read, layout } = readFromAPage()
  const { id, title } = read
  const deleted = Date.now()
  const listing = { updated: 1, instruments: ['piano'], measures: 16 }
  const gone = { id: 'gone', title: 'Gone' }
  const before = {
    listed: [
      { ...gone, ...listing, deleted },
      { id, title, ...listing },
    ],
    reports: [{ id, numbers: [1, 2, 3], items: [] }],
    scores: [
      { ...gone, updated: 1, score: { ...read, ...gone }, deleted },
      { id, title, updated: 1, score: read },
    ],
  }
  const { page, errors } = await pageWithLibrary(5, {
    ...before,
    sources: [{ id, layout }],
  })
  await page.goto(address)
  const row = page.getByRole('listitem').filter({ hasText: title })
  await row.getByText('piano · 16 measures').waitFor()
  const sources = [{ id, layout, pages: [3] }]
  assert.deepEqual(await libraryNow(page), {
    ...NO_BOOKS_OR_SONGS,
    ...withScan(id),
    ...before,
    lists: [],
    noted: [],
    soundfonts: [],
    sources,
  })

  await page.getByRole('button', { name: 'New list' }).click()
  await page.getByLabel('Name of a new list').fill('Evening')
  await page.getByRole('button', { name: 'Make', exact: true }).click()
  await page.getByRole('button', { name: `Add ${title}` }).click()
  await page
    .getByRole('button', { name: `Move ${title}`, exact: true })
    .waitFor()
  const { lists, ...others } = await libraryNow(page)
  assert.deepEqual(
    lists?.map(({ name, scores }) => ({ name, scores })),
    [{ name: 'Evening', scores: [id] }],
  )
  assert.deepEqual(others, {
    ...NO_BOOKS_OR_SONGS,
    ...withScan(id),
    ...before,
    noted: [],
    soundfonts: [],
    sources,
  })
  assert.deepEqual(errors, [])
})

test('a library that kept a list of its scores, and the measures passed as right apart from them, has those marked in its scores and the issues left counted, and its list and its pages are else as they were', async () => {
  const { read, layout } = readFromAPage()
  const { id, title } = read
  const listed = [
    { id, title, updated: 1, instruments: ['piano'], measures: 16 },
  ]
  const { page, errors } = await pageWithLibrary(3, {
    scores: [{ id, title, updated: 1, score: read }],
    listed,
    sources: [{ id, layout }],
    checked: [{ id, measures: [1] }],
  })
  await page.goto(address)
  const row = page.getByRole('listitem').filter({ hasText: title })
  // The issues are counted once the row stands.
  await row.getByText('piano · 16 measures · 1 issue').waitFor()
  const { scores, ...others } = await libraryNow(page)
  assert.deepEqual(others, {
    ...NO_BOOKS_OR_SONGS,
    ...withScan(id),
    listed: listed.map((one) => ({ ...one, issues: 1 })),
    lists: [],
    noted: [],
    reports: [],
    soundfonts: [],
    sources: [{ id, layout, pages: [3] }],
  })
  assert.deepEqual(
    scores?.map((stored) => stored.id),
    [id],
  )

  await row.getByRole('link').click()
  await page.locator('.systems svg').first().waitFor()
  await page.keyboard.press('!')
  assert.deepEqual(await issueLines(page), ['Measure 1: notes may be misread.'])
  assert.equal(await page.locator('.source-page > .unsure').count(), 1)
  assert.deepEqual(errors, [])
})

test('a library with no room for soundfonts gains it, and its scores, its lists, and what a place has of them are as they were', async () => {
  const score = odeToJoy()
  const { id, title } = score
  const stored = { id, title, updated: 1, written: 'mine' }
  const library = {
    listed: [{ ...stored, instruments: ['piano'], measures: 16 }],
    lists: [{ id: 'evening', name: 'Evening', scores: [id] }],
    noted: [{ id, rev: 3, holds: 'mine' }],
    reports: [{ id, numbers: [1, 2, 3], items: [] }],
    scores: [{ ...stored, score }],
    sources: [],
  }
  const { page, errors } = await pageWithLibrary(8, library)
  await page.goto(address)
  await page.getByRole('link', { name: new RegExp(title) }).waitFor()
  assert.deepEqual(await libraryNow(page), {
    ...NO_BOOKS_OR_SONGS,
    ...library,
    soundfonts: [],
  })
  assert.deepEqual(errors, [])
})

// Measures of quarter notes for a piano's right hand, or of chords of these
// notes, which a page 700 wide breaks over several lines.
function quarters(title: string, count: number, steps: Step[] = ['C']): Score {
  const empty = newScore({
    id: title.toLowerCase(),
    title,
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: count,
  })
  const [piano] = empty.parts
  const [right, left] = piano?.staves ?? []
  assert.ok(piano && right && left)
  const quarter = (): Event => ({
    duration: { base: 'quarter', dots: 0 },
    notes: steps.map((step) => ({ step, alter: 0, octave: 5 })),
  })
  const measures = right.measures.map((measure) => ({
    ...measure,
    voices: [{ events: [quarter(), quarter(), quarter(), quarter()] }],
  }))
  return { ...empty, parts: [{ ...piano, staves: [{ measures }, left] }] }
}

async function openQuarters(page: Page, score: Score): Promise<void> {
  await page.setViewportSize({ width: 700, height: 1000 })
  await page.locator('input[type=file]').setInputFiles({
    name: `${score.id}.gakufu`,
    mimeType: 'application/json',
    buffer: Buffer.from(scoreToFile(score)),
  })
  await page.locator('.systems .system').last().locator('svg').waitFor()
}

test('a hairpin taken off, and put back, is taken off and put back on every line it runs along', async () => {
  // Nine measures, with a crescendo from the first note to the last.
  const at = (measure: number, event: number) => ({
    part: 0,
    staff: 0,
    voice: 0,
    measure,
    event,
  })
  const score = toggleHairpin(
    quarters('Swell', 9),
    at(0, 0),
    at(8, 3),
    'crescendo',
  )

  const { page, errors } = await openApp()
  await openQuarters(page, score)
  const lines = page.locator('.systems .system')
  const hairpins = () =>
    lines.evaluateAll((systems) =>
      systems.map((system) => system.querySelectorAll('.vf-hairpin').length),
    )
  // The lines between the first and the last hold neither of its ends.
  const drawn = await hairpins()
  assert.ok(drawn.length >= 3, `${drawn.length} lines`)
  assert.deepEqual(new Set(drawn), new Set([1]))

  await page.keyboard.press('e')
  await lines.first().locator('.vf-notehead').first().click({ force: true })
  // The last head on a line is the left hand's rest, and the one before it
  // the right hand's last note.
  const heads = lines.last().locator('.vf-notehead')
  await heads
    .nth((await heads.count()) - 2)
    .click({ force: true, modifiers: ['Shift'] })
  await page.keyboard.press('<')
  assert.deepEqual(new Set(await hairpins()), new Set([0]))
  await page.keyboard.press('u')
  assert.deepEqual(await hairpins(), drawn)
  assert.deepEqual(errors, [])
})

// What the open score shows once it is left for the library and opened
// again, when no drawing of it is there to be kept.
async function drawnAnew(page: Page, title: string): Promise<string[]> {
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await openSample(page, title)
  await laidOut(page)
  // A guitar's score opens with its neck beside it, which leaves the lines
  // less room.
  const neck = page.getByRole('img', { name: /^Fretboard/ })
  if ((await neck.count()) > 0) {
    await page.keyboard.press('p')
    await neck.waitFor({ state: 'detached' })
    await laidOut(page)
  }
  return drawings(page)
}

async function typeLine(page: Page, line: string): Promise<void> {
  await page.keyboard.press(':')
  await page.getByRole('combobox', { name: 'Typed line' }).waitFor()
  await page.keyboard.type(line)
  await page.keyboard.press('Enter')
}

test('a clef changed in the middle of a measure leaves every line as the score opened anew shows it', async () => {
  const { page, errors } = await openApp()
  await openQuarters(page, quarters('Clefs', 12))
  const lines = page.locator('.systems .system')
  assert.ok((await lines.count()) >= 3, `${await lines.count()} lines`)
  const opened = await drawings(page)

  // From the third note of the second line's first measure, so the measures
  // after it, on that line and the ones under it, are in the bass clef too.
  await page.keyboard.press('e')
  await lines.nth(1).locator('.vf-notehead').nth(2).click({ force: true })
  await typeLine(page, 'clef bass')
  const changed = await drawings(page)
  assert.equal(changed[0], opened[0])
  assert.notEqual(changed[1], opened[1])
  assert.notEqual(changed.at(-1), opened.at(-1))
  assert.deepEqual(await drawnAnew(page, 'Clefs'), changed)
  assert.deepEqual(errors, [])
})

test('an octave line put over notes on three lines, taken off, and put back leaves every line as the score opened anew shows it', async () => {
  const { page, errors } = await openApp()
  await openQuarters(page, quarters('Octaves', 12))
  const lines = page.locator('.systems .system')
  assert.ok((await lines.count()) >= 3, `${await lines.count()} lines`)
  const opened = await drawings(page)

  // From the first line's third note to the third line's second.
  await page.keyboard.press('e')
  await lines.first().locator('.vf-notehead').nth(2).click({ force: true })
  await lines
    .nth(2)
    .locator('.vf-notehead')
    .nth(1)
    .click({ force: true, modifiers: ['Shift'] })
  await typeLine(page, '8va')
  const under = await drawings(page)
  for (const line of [0, 1, 2]) assert.notEqual(under[line], opened[line])

  await typeLine(page, '8va')
  assert.deepEqual(await drawings(page), opened)
  await typeLine(page, '8va')
  assert.deepEqual(await drawings(page), under)
  assert.deepEqual(await drawnAnew(page, 'Octaves'), under)
  assert.deepEqual(errors, [])
})

test('words typed as a verse’s text are drawn on their line and no other while they are typed, and cancelled leave every line as the score opened anew shows it', async () => {
  const { page, errors } = await openApp()
  await openQuarters(page, quarters('Words', 12))
  // Wider than four measures need, so words under them move none to the
  // next line.
  await page.setViewportSize({ width: 780, height: 1000 })
  await laidOut(page)
  const lines = page.locator('.systems .system')
  assert.equal(await lines.count(), 3)
  const opened = await drawings(page)

  await page.keyboard.press('e')
  await lines.first().locator('.vf-notehead').first().click({ force: true })
  await openVersesAsText(page)
  await page.keyboard.type('la la mi')
  await lines.first().getByText('mi').waitFor()
  const typed = await drawings(page)
  assert.notEqual(typed[0], opened[0])
  assert.deepEqual(typed.slice(1), opened.slice(1))

  await page.keyboard.press('Escape')
  assert.equal(await page.locator('.verse-text').count(), 0)
  assert.deepEqual(await drawings(page), opened)
  assert.deepEqual(await drawnAnew(page, 'Words'), opened)
  assert.deepEqual(errors, [])
})

// Puts words under the whole voice as its text, from the open score's first
// note on, and keeps them.
async function setWords(page: Page, words: string): Promise<void> {
  await page.locator('.systems .vf-notehead').first().click({ force: true })
  await openVersesAsText(page)
  await page.keyboard.press('Control+a')
  await page.keyboard.type(words)
  await page.keyboard.press('Control+Enter')
  await versesBox(page).waitFor({ state: 'detached' })
}

// How many lines after held syllables each line of the open score has.
function heldLines(page: Page): Promise<number[]> {
  return page
    .locator('.systems .system')
    .evaluateAll((systems) =>
      systems.map((system) => system.querySelectorAll('.vf-extender').length),
    )
}

test('a syllable held on to the next line, and held no more, has its line drawn on both and taken off both, and leaves every line as the score opened anew shows it', async () => {
  const { page, errors } = await openApp()
  await openQuarters(page, quarters('Held', 12))
  // Four measures of four notes on each line, words and all.
  await page.setViewportSize({ width: 780, height: 1000 })
  await laidOut(page)
  const lines = page.locator('.systems .system')
  assert.equal(await lines.count(), 3)
  // From the first note of the first line to the second of the second line,
  // with nothing sung between them, or the first syllable held up to there.
  const apart = `la${' *'.repeat(16)} mi`
  const joined = `la${' _'.repeat(16)} mi`

  await page.keyboard.press('e')
  await setWords(page, apart)
  const unheld = await drawings(page)
  assert.deepEqual(await heldLines(page), [0, 0, 0])

  await setWords(page, joined)
  const held = await drawings(page)
  assert.deepEqual(await heldLines(page), [1, 1, 0])
  assert.equal(held[2], unheld[2])
  assert.deepEqual(await drawnAnew(page, 'Held'), held)

  await page.keyboard.press('e')
  await setWords(page, apart)
  assert.deepEqual(await drawings(page), unheld)
  assert.deepEqual(await drawnAnew(page, 'Held'), unheld)
  assert.deepEqual(errors, [])
})

test('a word put under a note that a syllable is held over ends its line there and on the lines after, whose notes are as they were, and undone gives it back', async () => {
  const { page, errors } = await openApp()
  await openQuarters(page, quarters('Cut short', 12))
  // Four measures of four notes on each line, words and all.
  await page.setViewportSize({ width: 780, height: 1000 })
  await laidOut(page)
  const lines = page.locator('.systems .system')
  assert.equal(await lines.count(), 3)
  // From the first note to the sixth of the third line. The second line has
  // no word of its own, and so no room for the words' lines.
  await page.keyboard.press('e')
  await setWords(page, `la${' _'.repeat(36)} mi`)
  assert.deepEqual(await heldLines(page), [1, 0, 1])
  const held = await drawings(page)

  // Under the first note of the second line's second measure, which has the
  // four notes and the left hand's rest of the first before it.
  await lines.nth(1).locator('.vf-notehead').nth(5).click({ force: true })
  await page.keyboard.press('w')
  await page.keyboard.type('oh')
  await page.keyboard.press('Enter')
  assert.deepEqual(await heldLines(page), [1, 1, 0])
  const cut = await drawings(page)

  await page.keyboard.press('u')
  assert.deepEqual(await drawings(page), held)
  await page.keyboard.press('Shift+U')
  assert.deepEqual(await drawings(page), cut)
  assert.deepEqual(await drawnAnew(page, 'Cut short'), cut)
  assert.deepEqual(errors, [])
})

test('a measure passed as right loses its tag, comes by it again when that is undone, and every line is as the score opened anew shows it', async () => {
  const score = quarters('Passed', 12)
  const [piano] = score.parts
  const [right, left] = piano?.staves ?? []
  assert.ok(piano && right && left)
  // The tenth measure is a beat short.
  const measures = right.measures.map((measure, index) => {
    const [voice] = measure.voices
    return index === 9 && voice
      ? { ...measure, voices: [{ events: voice.events.slice(1) }] }
      : measure
  })
  const short = {
    ...score,
    parts: [{ ...piano, staves: [{ measures }, left] }],
  }
  const { page, errors } = await openApp()
  await openQuarters(page, short)
  const lines = page.locator('.systems .system')
  assert.ok((await lines.count()) >= 3, `${await lines.count()} lines`)
  const opened = await drawings(page)
  const tags = page.locator('.overlay .issue-tag')
  assert.deepEqual(await tags.allTextContents(), ['short'])

  await page.keyboard.press('e')
  await page.keyboard.press('F8')
  await page.keyboard.press('Enter')
  assert.equal(
    await page.locator('.status .notice').textContent(),
    'No issues.',
  )
  assert.equal(await tags.count(), 0)
  assert.deepEqual(await drawings(page), opened)
  await page.keyboard.press('u')
  assert.deepEqual(await tags.allTextContents(), ['short'])
  assert.deepEqual(await drawings(page), opened)
  await page.keyboard.press('Shift+U')
  assert.equal(await tags.count(), 0)
  assert.deepEqual(await drawnAnew(page, 'Passed'), opened)
  assert.equal(await tags.count(), 0)
  assert.deepEqual(errors, [])
})

test('a dark theme, and a score left on its light paper under it, change how the lines look and nothing of what is drawn, which is as the score opened anew shows it', async () => {
  const { page, errors } = await openApp()
  await openQuarters(page, quarters('Paper', 12))
  const opened = await drawings(page)
  const filters = () =>
    page
      .locator('.systems svg')
      .evaluateAll((all) => all.map((svg) => getComputedStyle(svg).filter))
  const count = opened.length
  assert.ok(count >= 3, `${count} lines`)
  assert.deepEqual(await filters(), Array(count).fill('none'))

  await openOptions(page)
  await page.getByRole('radio', { name: 'Dark', exact: true }).check()
  assert.deepEqual(
    await filters(),
    Array(count).fill('invert(1) hue-rotate(180deg)'),
  )
  assert.deepEqual(await drawings(page), opened)
  const choice = page.getByRole('group', { name: 'Score when dark' })
  await choice.getByLabel('On its paper').check()
  assert.deepEqual(await filters(), Array(count).fill('none'))
  assert.deepEqual(await drawings(page), opened)
  await choice.getByLabel('As the app').check()
  assert.deepEqual(
    await filters(),
    Array(count).fill('invert(1) hue-rotate(180deg)'),
  )
  assert.deepEqual(await drawings(page), opened)

  await page.keyboard.press('Escape')
  assert.deepEqual(await drawnAnew(page, 'Paper'), opened)
  assert.deepEqual(errors, [])
})

test('the music made larger, and smaller again, leaves every line as the score opened anew at that size shows it', async () => {
  const { page, errors } = await openApp()
  await openQuarters(page, quarters('Sizes', 12))
  const opened = await drawings(page)

  await openOptions(page)
  const size = page.getByRole('group', { name: 'Music size' })
  await size.getByLabel('Large').check()
  await laidOut(page)
  const large = await drawings(page)
  assert.notEqual(large[0], opened[0])
  await page.keyboard.press('Escape')
  assert.deepEqual(await drawnAnew(page, 'Sizes'), large)

  await openOptions(page)
  await size.getByLabel('Medium').check()
  await laidOut(page)
  assert.deepEqual(await drawings(page), opened)
  await page.keyboard.press('Escape')
  assert.deepEqual(await drawnAnew(page, 'Sizes'), opened)
  assert.deepEqual(errors, [])
})

// Marks past pitch and length, each put at a note of the first line and
// taken off again by what is typed, with the lines it changes: its own, and
// for a glissando at the end of the line the next, which it comes in on.
const MARKS: {
  name: string
  on: string[]
  off: string
  at: 'inside' | 'last'
  changes: number[]
  // For a guitar's marks, the notes of each measure of the score they are put
  // on, which has its tablature shown.
  guitar?: Step[]
}[] = [
  {
    name: 'small notes',
    on: ['grace d e slur'],
    off: 'grace',
    at: 'inside',
    changes: [0],
  },
  {
    name: 'a small note with an accidental at the end of a line',
    on: ['grace c#'],
    off: 'grace',
    at: 'last',
    changes: [0],
  },
  {
    name: 'a trill with its line and its accidental',
    on: ['trill', 'wavy', 'ornament b'],
    off: 'trill',
    at: 'inside',
    changes: [0],
  },
  {
    name: 'a mordent',
    on: ['mordent'],
    off: 'mordent',
    at: 'inside',
    changes: [0],
  },
  { name: 'a turn', on: ['turn'], off: 'turn', at: 'inside', changes: [0] },
  {
    name: 'an arpeggio sign',
    on: ['arpeggio down'],
    off: 'arpeggio down',
    at: 'inside',
    changes: [0],
  },
  {
    name: 'a tremolo',
    on: ['tremolo 3'],
    off: 'tremolo',
    at: 'inside',
    changes: [0],
  },
  {
    name: 'a tremolo between two notes',
    on: ['between 2'],
    off: 'between',
    at: 'inside',
    changes: [0],
  },
  {
    name: 'a glissando',
    on: ['glissando'],
    off: 'glissando',
    at: 'inside',
    changes: [0],
  },
  {
    name: 'a glissando on to the next line',
    on: ['wavy glissando'],
    off: 'wavy glissando',
    at: 'last',
    changes: [0, 1],
  },
  { name: 'a sforzando', on: ['sfz'], off: 'sfz', at: 'inside', changes: [0] },
  {
    name: 'a staccatissimo',
    on: ['staccatissimo'],
    off: 'staccatissimo',
    at: 'inside',
    changes: [0],
  },
  {
    name: 'a breath mark',
    on: ['breath'],
    off: 'breath',
    at: 'last',
    changes: [0],
  },
  {
    name: 'a caesura',
    on: ['caesura'],
    off: 'caesura',
    at: 'inside',
    changes: [0],
  },
  {
    name: 'words over the staff that run past their note',
    on: ['text dolce'],
    off: 'text',
    at: 'last',
    changes: [0],
  },
  {
    name: 'words under the staff',
    on: ['expression dolce'],
    off: 'expression',
    at: 'inside',
    changes: [0],
  },
  {
    name: 'a rehearsal mark',
    on: ['rehearsal A'],
    off: 'rehearsal',
    at: 'last',
    changes: [0],
  },
  {
    name: 'a glissando on a tablature',
    on: ['glissando'],
    off: 'glissando',
    at: 'last',
    changes: [0, 1],
    guitar: ['D', 'C', 'D', 'C'],
  },
  {
    name: 'a hammer-on',
    on: ['hammer'],
    off: 'hammer',
    at: 'inside',
    changes: [0],
    guitar: ['D', 'C', 'D', 'C'],
  },
  {
    name: 'a hammer-on to the next line',
    on: ['hammer'],
    off: 'hammer',
    at: 'last',
    changes: [0, 1],
    guitar: ['D', 'C', 'D', 'C'],
  },
  {
    name: 'a pull-off to the next line',
    on: ['pull'],
    off: 'pull',
    at: 'last',
    changes: [0, 1],
    guitar: ['C', 'D', 'C', 'D'],
  },
  {
    name: 'a slide',
    on: ['slide'],
    off: 'slide',
    at: 'inside',
    changes: [0],
    guitar: ['D', 'C', 'D', 'C'],
  },
  {
    name: 'a slide to the next line',
    on: ['slide'],
    off: 'slide',
    at: 'last',
    changes: [0, 1],
    guitar: ['D', 'C', 'D', 'C'],
  },
  {
    name: 'a bend',
    on: ['bend full'],
    off: 'bend',
    at: 'inside',
    changes: [0],
    guitar: ['D', 'C', 'D', 'C'],
  },
  {
    name: 'a bend before its note, at the end of a line',
    on: ['bend pre 1/2'],
    off: 'bend',
    at: 'last',
    changes: [0],
    guitar: ['D', 'C', 'D', 'C'],
  },
  {
    name: 'a slide into a note from none',
    on: ['slide in up'],
    off: 'slide in up',
    at: 'inside',
    changes: [0],
    guitar: ['D', 'C', 'D', 'C'],
  },
  {
    name: 'a slide off a note to none',
    on: ['slide out down'],
    off: 'slide out down',
    at: 'last',
    changes: [0],
    guitar: ['D', 'C', 'D', 'C'],
  },
]

// A guitar's score of so many measures of these quarter notes, with its
// tablature.
function onGuitar(title: string, count: number, steps: Step[]): Score {
  const empty = newScore({
    id: title.toLowerCase(),
    title,
    instrument: 'guitar',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: count,
  })
  const events = steps.map((step): Event => ({
    duration: { base: 'quarter', dots: 0 },
    notes: [{ step, alter: 0, octave: 4 }],
  }))
  return {
    ...empty,
    parts: empty.parts.map((part) => ({
      ...part,
      showTab: true,
      staves: part.staves.map(({ measures }) => ({
        measures: measures.map((measure) => ({
          ...measure,
          voices: [{ events }],
        })),
      })),
    })),
  }
}

// Opens a score of three lines of four measures of chords, wide enough that
// the room a mark takes moves no measure to the next line.
async function openThreeLines(
  page: Page,
  title: string,
  guitar?: Step[],
): Promise<void> {
  await openQuarters(
    page,
    guitar ? onGuitar(title, 12, guitar) : quarters(title, 12, ['C', 'E']),
  )
  await page.setViewportSize({ width: 820, height: 1000 })
  await laidOut(page)
  assert.equal(await page.locator('.systems .system').count(), 3)
}

// Selects the first chord of the open score, to be edited, or the last one
// on its first line, after which that line has the left hand's rest. A guitar
// has no left hand, and its second note is selected.
async function selectOnFirstLine(
  page: Page,
  at: 'inside' | 'last',
  isGuitar = false,
): Promise<void> {
  await page.keyboard.press('e')
  const heads = page.locator('.systems .system').first().locator('.vf-notehead')
  const after = isGuitar ? 1 : 2
  const index = at === 'last' ? (await heads.count()) - after : 1
  await heads.nth(index).click({ force: true })
}

// The lines that show something else than they did, by their numbers.
function changedLines(before: string[], after: string[]): number[] {
  return after.flatMap((line, index) => (line === before[index] ? [] : [index]))
}

for (const { name, on, off, at, changes, guitar } of MARKS) {
  test(`${name} put on a drawn score, and taken off, changes the lines it is drawn on and no other, and leaves every line as the score opened anew shows it`, async () => {
    const { page, errors } = await openApp()
    await openThreeLines(page, 'Marks', guitar)
    const opened = await drawings(page)

    await selectOnFirstLine(page, at, guitar !== undefined)
    for (const line of on) await typeLine(page, line)
    const marked = await drawings(page)
    assert.deepEqual(changedLines(opened, marked), changes)
    assert.deepEqual(await drawnAnew(page, 'Marks'), marked)

    await selectOnFirstLine(page, at, guitar !== undefined)
    await typeLine(page, off)
    assert.deepEqual(await drawings(page), opened)
    await page.keyboard.press('u')
    assert.deepEqual(await drawings(page), marked)
    assert.deepEqual(errors, [])
  })
}

test('a small note lowered at the end of a line has the same note natural on the next, and taken off has it plain again, and leaves every line as the score opened anew shows it', async () => {
  const { page, errors } = await openApp()
  await openThreeLines(page, 'Natural')
  // The last chord of the line leaves E, which the next line starts with.
  await selectOnFirstLine(page, 'last')
  await page.keyboard.press('ArrowDown')
  const plain = await drawings(page)

  await typeLine(page, 'grace eb')
  const lowered = await drawings(page)
  assert.deepEqual(changedLines(plain, lowered), [0, 1])
  assert.deepEqual(await drawnAnew(page, 'Natural'), lowered)

  await selectOnFirstLine(page, 'last')
  await typeLine(page, 'grace')
  assert.deepEqual(await drawings(page), plain)
  assert.deepEqual(errors, [])
})
