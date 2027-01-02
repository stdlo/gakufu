// The editor's modes, and the fingering panel beside the score.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  eventAt,
  newScore,
  scoreToFile,
  setStaffCount,
  writeEvents,
  type Event,
  type Note,
  type Step,
} from '@gakufu/core'
import { laidOut } from './laidOut.ts'
import { savedScore } from './savedScore.ts'
import {
  chooseInWindow,
  firstVoice,
  linkTo,
  openApp,
  openLink,
  openSample,
  playAt,
  showAlso,
} from './editorPage.ts'
import {
  AM,
  C,
  EM,
  G,
  LONG_SCORE,
  THROUGH_THE_MODES,
  markedStudy,
  marksOnNeck,
  modeShown,
  openWithTablature,
  placesOnScreen,
  playsThrough,
  shapesOver,
} from './modesPage.ts'

test('a guitar score shows its notes on the neck, and its tablature can be hidden', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Study in A minor')
  await page.keyboard.press('p')
  const neck = page.getByRole('img', { name: /^Fretboard/ })
  assert.equal(
    await neck.getAttribute('aria-label'),
    'Fretboard: string 5 fret 0',
  )
  await page.keyboard.press('ArrowRight')
  assert.equal(
    await neck.getAttribute('aria-label'),
    'Fretboard: string 4 fret 2',
  )
  const firstSystem = () =>
    document.querySelector('.systems svg')?.innerHTML.length ?? 0
  const withTab = await page.evaluate(firstSystem)
  await page.getByRole('button', { name: 'More', exact: true }).click()
  await page.getByRole('button', { name: 'Guitar tab', exact: true }).click()
  // The first system is drawn again without its tablature staff.
  await page.waitForFunction(
    (before) =>
      (document.querySelector('.systems svg')?.innerHTML.length ?? before) <
      before * 0.8,
    withTab,
  )
  // Its word on the Find line brings the tablature back.
  await page.keyboard.press('Escape')
  for (const key of ['e', ':']) await page.keyboard.press(key)
  await page.keyboard.type('tab')
  await page.keyboard.press('Enter')
  await page.waitForFunction(
    (before) =>
      document.querySelector('.systems svg')?.innerHTML.length === before,
    withTab,
  )
  assert.deepEqual(errors, [])
})

test('the neck shows the whole shape a picked note belongs to and the next one, and a press on a shape goes to it', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Study in A minor')
  await page.keyboard.press('p')
  await page.locator('.shapes [aria-current]').waitFor()
  assert.deepEqual(await shapesOver(page), {
    names: [AM, C, G, EM, AM, C, G, AM],
    present: AM,
    next: C,
  })
  // The open A at the cursor, the other four strings of the shape, and of C
  // the two places that A minor has not. Three of the five stay.
  assert.deepEqual(await marksOnNeck(page), {
    now: 1,
    hand: 4,
    next: 2,
    stays: 3,
  })
  await page.getByRole('button', { name: G }).first().click()
  await page.getByRole('img', { name: 'string 6 fret 3' }).waitFor()
  await page.locator('.shapes li:nth-child(3)[aria-current]').waitFor()
  assert.equal((await shapesOver(page)).next, EM)
  // The whole measure selected is still one shape, and two measures are not.
  await page.keyboard.press('m')
  await page.waitForFunction(
    () => document.querySelectorAll('.fretboard .mark.now').length === 5,
  )
  assert.equal((await marksOnNeck(page)).hand, 0)
  await page.keyboard.press('Shift+ArrowRight')
  await page.locator('.fretboard .mark.next').first().waitFor({
    state: 'detached',
  })
  assert.deepEqual(errors, [])
})

test('a chord’s name worked out from the notes is written over them with one press, only while editing', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Study in A minor')
  await page.keyboard.press('p')
  await page.locator('.shapes [aria-current]').waitFor()
  const strip = page.getByRole('list', { name: 'Shapes' })
  await strip.getByText('(Em)').waitFor()
  assert.equal(await strip.getByRole('button', { name: /^Write/ }).count(), 0)
  await page.keyboard.press('e')
  await strip.getByRole('button', { name: 'Write Em' }).click()
  await strip.getByText('Em', { exact: true }).waitFor()
  assert.equal(await strip.getByRole('button', { name: 'Write Em' }).count(), 0)
  const score = await savedScore(page, 'Study in A minor')
  assert.deepEqual(
    [0, 1, 2, 3, 4].map(
      (measure) => firstVoice(score, measure)?.[0]?.chordSymbol,
    ),
    [undefined, undefined, undefined, 'Em', undefined],
  )
  assert.deepEqual(errors, [])
})

test('while the score plays the shapes go on with the music', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Study in A minor')
  await page.keyboard.press('p')
  await page.locator('.shapes [aria-current]').waitFor()
  await page.keyboard.press('Space')
  await page.locator('.shapes li:nth-child(2)[aria-current]').waitFor()
  await playsThrough(page, 3, EM)
  // Stopped, the panel is at the selected note again.
  await page.keyboard.press('Escape')
  await page.locator('.shapes li:nth-child(1)[aria-current]').waitFor()
  assert.deepEqual(errors, [])
})

test('while a passage repeats the shapes go round with it, and after its last the first is next', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Study in A minor')
  await page.keyboard.press('p')
  await page.locator('.shapes [aria-current]').waitFor()
  await page.keyboard.press('m')
  await page.keyboard.press('Shift+ArrowRight')
  await page.keyboard.press('%')
  const shape = (nth: number) =>
    page.locator(`.shapes li:nth-child(${nth})[aria-current]`).waitFor()
  await shape(2)
  await shape(1)
  await shape(2)
  await page.getByText('Repeating.').waitFor()
  await playsThrough(page, 1, C)
  await playsThrough(page, 2, AM)
  assert.deepEqual(errors, [])
})

test('a repeating passage that began in the strip’s earlier measures has its first shape at the strip’s end once its last is reached, slid into sight', async () => {
  const { page, errors } = await openApp()
  await page.setViewportSize({ width: 390, height: 844 })
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('p')
  await showAlso(page, 'guitar')
  await page.locator('.shapes [aria-current]').waitFor()
  // The strip has eight measures at a time, with one shape in each: measure 8
  // ends the first eight, and the passage goes on into measure 9.
  for (let measure = 1; measure < 8; measure += 1) {
    await page.keyboard.press(']')
  }
  await page.locator('.shapes li:nth-child(8)[aria-current]').waitFor()
  const { present: first = '' } = await shapesOver(page)
  for (const key of ['m', 'Shift+ArrowRight', '%']) {
    await page.keyboard.press(key)
  }
  await page.waitForFunction((name) => {
    const strip = document.querySelector(
      '.shapes:has(li:first-child[aria-current])',
    )
    const next = strip?.querySelector('li:nth-child(9).next')
    if (!strip || !next) return false
    const { left, right } = strip.getBoundingClientRect()
    const box = next.getBoundingClientRect()
    return (
      next.querySelector('.play')?.ariaLabel === name &&
      box.left >= left &&
      box.right <= right
    )
  }, first)
  assert.deepEqual(errors, [])
})

test('through the upper notes of a trill the neck keeps the note it is over', async () => {
  const { page, errors } = await openApp()
  const whole = (fret: number, trilled: Partial<Event> = {}): Event => ({
    duration: { base: 'whole', dots: 0 },
    notes: [{ step: 'D', alter: 0, octave: 4, string: 2, fret }],
    ...trilled,
  })
  const empty = newScore({
    id: 'trill',
    title: 'Trill',
    instrument: 'guitar',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 2,
  })
  const { score } = writeEvents(
    empty,
    { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 },
    [
      whole(3, { ornament: { kind: 'trill' }, chordSymbol: 'D' }),
      whole(3, { chordSymbol: 'G' }),
    ],
  )
  await page.locator('input[type=file]').setInputFiles({
    name: 'trill.gakufu',
    mimeType: 'application/json',
    buffer: Buffer.from(scoreToFile(score)),
  })
  await page.locator('.systems svg').first().waitFor()
  await page.keyboard.press('p')
  await page.locator('.fretboard .mark.now').waitFor()
  // The fewest filled marks the neck has had since.
  await page.locator('.fretboard').evaluate((neck) => {
    const filled = () => neck.querySelectorAll('.mark.now').length
    neck.setAttribute('data-fewest', String(filled()))
    new MutationObserver(() => {
      const before = Number(neck.getAttribute('data-fewest'))
      if (filled() < before) neck.setAttribute('data-fewest', String(filled()))
    }).observe(neck, { childList: true, subtree: true })
  })
  await page.keyboard.press('Space')
  await page.locator('.shapes li:nth-child(2)[aria-current]').waitFor()
  assert.equal(
    await page.locator('.fretboard').getAttribute('data-fewest'),
    '1',
  )
  assert.deepEqual(errors, [])
})

test('the last measure is deleted while it sounds, and the fingering panel goes on with what is left', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Jingle Bells')
  await page.keyboard.press('p')
  await page.keyboard.press('e')
  await page.keyboard.press('$')
  // Slowed down, the measure is still heard when it is gone.
  await playAt(page, '0.4')
  await page.keyboard.press('Space')
  const playing = page.getByText('Playing. Space pauses')
  await playing.waitFor()
  await page.keyboard.press('Control+k')
  await page.keyboard.type('delete measure')
  await page.keyboard.press('Enter')
  await page.getByText('Measure 15 of 15').waitFor()
  assert.ok(await playing.isVisible())
  await page.locator('.now-and-next [aria-current]').waitFor()
  assert.deepEqual(errors, [])
})

test('while grace notes, a trill, tremolos, and a glissando play, the shapes are those of the written notes', async () => {
  const { page, errors } = await openLink(linkTo(markedStudy()))
  await page.locator('.systems svg').first().waitFor()
  await page.keyboard.press('p')
  await page.locator('.shapes [aria-current]').waitFor()
  const written = { names: [AM, C, G, EM, AM, C, G, AM], present: AM, next: C }
  assert.deepEqual(await shapesOver(page), written)
  await page.keyboard.press('Space')
  await page.locator('.shapes li:nth-child(2)[aria-current]').waitFor()
  await page.locator('.shapes li:nth-child(3)[aria-current]').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('.shapes li:nth-child(1)[aria-current]').waitFor()
  assert.deepEqual(await shapesOver(page), written)
  assert.deepEqual(errors, [])
})

test('a piano’s hand is shown on its keys with its fingers, the right for the upper staff and the left for the lower', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('p')
  const panel = page.getByRole('complementary', { name: 'Fingering' })
  await panel.getByRole('heading', { name: 'Right hand' }).waitFor()
  await panel
    .getByRole('img', {
      name: 'C4 finger 1, D4 finger 2, E4 finger 3, F4 finger 4, G4 finger 5',
      exact: true,
    })
    .waitFor()
  assert.equal(await panel.locator('.hand-keys .mark.now').count(), 1)
  await page.keyboard.press('j')
  await panel.getByRole('heading', { name: 'Left hand' }).waitFor()
  await panel
    .locator('.hand-keys .mark.now >> nth=2')
    .waitFor({ state: 'attached' })
  assert.deepEqual(errors, [])
})

test('a piano part of one staff has on its keys the hand that its staff is for', async () => {
  const { page, errors } = await openApp()
  const both = newScore({
    id: 'left',
    title: 'Left hand alone',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 1,
  })
  const { score } = writeEvents(
    both,
    { part: 0, staff: 1, measure: 0, voice: 0, tick: 0 },
    [
      {
        duration: { base: 'whole', dots: 0 },
        notes: [{ step: 'C', alter: 0, octave: 3 }],
      },
    ],
  )
  const alone = setStaffCount(score, 0, 1)
  assert.ok(alone)
  await page.locator('input[type=file]').setInputFiles({
    name: 'left.gakufu',
    mimeType: 'application/json',
    buffer: Buffer.from(scoreToFile(alone)),
  })
  await page.locator('.systems svg').first().waitFor()
  await page.keyboard.press('p')
  await page
    .getByRole('complementary', { name: 'Fingering' })
    .getByRole('heading', { name: 'Left hand' })
    .waitFor()
  assert.deepEqual(errors, [])
})

test('a chord symbol over a melody’s note or a rest has its chord on the keys, to be heard, and notes that are a chord stay as they are written', async () => {
  const { page, errors } = await openApp()
  const empty = newScore({
    id: 'lead',
    title: 'Lead',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 3,
  })
  const whole = { base: 'whole', dots: 0 } as const
  const note = (step: Step, octave: number): Note => ({
    step,
    alter: 0,
    octave,
  })
  const { score } = writeEvents(
    empty,
    { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 },
    [
      { duration: whole, chordSymbol: 'Cmaj7', notes: [note('E', 5)] },
      { duration: whole, chordSymbol: 'Am7', notes: [] },
      {
        duration: whole,
        chordSymbol: 'F',
        notes: [note('A', 3), note('C', 4), note('F', 4)],
      },
    ],
  )
  await page.locator('input[type=file]').setInputFiles({
    name: 'lead.gakufu',
    mimeType: 'application/json',
    buffer: Buffer.from(scoreToFile(score)),
  })
  await page.locator('.systems svg').first().waitFor()
  await page.keyboard.press('p')
  const hand = page.getByRole('region', { name: 'Right hand' })
  const hear = hand.getByRole('button', { name: 'Play this' })
  for (const keys of [
    'C4 finger 1, E4 finger 2, G4 finger 3, B4 finger 5',
    'A4 finger 1, C5 finger 2, E5 finger 3, G5 finger 5',
    'A3 finger 1, C4 finger 2, F4 finger 5',
  ]) {
    await hand.getByRole('img', { name: keys, exact: true }).waitFor()
    assert.equal(await hear.isEnabled(), true)
    await page.keyboard.press('l')
  }
  assert.deepEqual(errors, [])
})

test('a recorder’s fingering is beside the next one, with the holes that change marked', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Jingle Bells')
  await page.keyboard.press('p')
  const fingerings = page.locator('.now-and-next li')
  await fingerings.last().waitFor()
  assert.deepEqual(await fingerings.allInnerTexts(), ['B5', 'D6'])
  // From B to D the thumb and the first finger lift, and the second goes down.
  assert.equal(await fingerings.first().locator('.change').count(), 0)
  assert.equal(await fingerings.last().locator('.change').count(), 3)
  assert.deepEqual(errors, [])
})

test('while a passage repeats, a recorder’s last note has the passage’s first beside it', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Jingle Bells')
  await page.keyboard.press('p')
  // Measure 8 is A and D, and the one after it begins with B.
  for (let measure = 1; measure < 8; measure += 1) {
    await page.keyboard.press(']')
  }
  for (const key of ['m', '%']) await page.keyboard.press(key)
  await page
    .locator('.now-and-next:has([aria-current] :text-is("D6")) .next')
    .getByText('A5', { exact: true })
    .waitFor()
  assert.deepEqual(errors, [])
})

test('a recorder’s other ways for a chord leave out the note that is drawn already', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('p')
  await showAlso(page, 'recorder')
  // The lower staff begins with C, E, and G.
  await page.keyboard.press('j')
  const recorder = page.getByRole('region', { name: 'Recorder' })
  await recorder.locator('[aria-current]').getByText('G5').waitFor()
  await recorder.getByRole('button', { name: 'Other fingerings' }).click()
  assert.deepEqual(
    await recorder.locator('.other-ways strong').allTextContents(),
    ['C5', 'E5'],
  )
  assert.deepEqual(errors, [])
})

test('a piano staff is shown on a guitar’s neck as the shapes of its measures', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('p')
  await showAlso(page, 'guitar')
  await page.getByRole('list', { name: 'Shapes' }).waitFor()
  const { names, present } = await shapesOver(page)
  assert.equal(present, 'Go to notes, frets x x x x x 0-1-3')
  assert.deepEqual(names.slice(0, 4), [
    'Go to notes, frets x x x x x 0-1-3',
    'Go to notes, frets x x x x 3 0-1-3',
    'Go to notes, frets x x x x 1-3 0',
    'Go to notes, frets x x x x 3 0',
  ])
  // The cursor on the lower staff is over its chords.
  await page.keyboard.press('j')
  await page
    .getByRole('button', { name: 'Go to C, frets x 3 2 0 x x' })
    .first()
    .waitFor()
  assert.equal((await shapesOver(page)).next, 'Go to G/B, frets x 2 0 0 x x')
  // While editing, a click on this neck writes nothing: its places are not
  // the piano's.
  await page.keyboard.press('e')
  await page.getByRole('list', { name: 'Shapes' }).waitFor()
  assert.equal(await page.locator('.fretboard .pick').count(), 0)
  assert.deepEqual(errors, [])
})

test('the fingering panel shows the score’s own instrument, and another only once it is asked for, which that score keeps', async () => {
  const { page, errors } = await openApp()
  const shown = () => page.locator('.hand h2').allTextContents()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('p')
  await page.locator('.hand-keys').waitFor()
  assert.deepEqual(await shown(), ['Right hand'])
  assert.equal(await page.locator('.hand .drawing svg').count(), 1)
  await showAlso(page, 'guitar')
  await page.locator('.fretboard').waitFor()
  assert.deepEqual(await shown(), ['Right hand', 'Guitar'])

  await page.reload()
  await page.locator('.systems svg').first().waitFor()
  await page.keyboard.press('p')
  await page.locator('.fretboard').waitFor()
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await openSample(page, 'Jingle Bells')
  await page.keyboard.press('p')
  await page.locator('.now-and-next').waitFor()
  assert.deepEqual(await shown(), ['Soprano recorder'])
  assert.deepEqual(errors, [])
})

test('an instrument that another tab takes off a score goes from this one, and is not brought back by it', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('p')
  await showAlso(page, 'guitar')
  await page.locator('.fretboard').waitFor()

  const other = await page.context().newPage()
  await other.goto(page.url())
  await other.locator('.systems svg').first().waitFor()
  await other.keyboard.press('p')
  await other.locator('.fretboard').waitFor()
  await showAlso(other)
  await page.locator('.fretboard').waitFor({ state: 'detached' })

  // What this tab asks for next is kept beside what the other has stored.
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await openSample(page, 'Jingle Bells')
  await page.keyboard.press('p')
  await showAlso(page, 'piano')
  await page.locator('.hand-keys').waitFor()
  await other.reload()
  await other.locator('.systems svg').first().waitFor()
  await other.keyboard.press('p')
  await other.locator('.hand-keys').waitFor()
  assert.equal(await other.locator('.fretboard').count(), 0)
  assert.deepEqual(errors, [])
})

test('the names of the notes, how they sound, and the other ways to play them are a press away from the keys and the neck', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  for (const key of ['e', 'p', 'j']) await page.keyboard.press(key)
  const hand = page.getByRole('region', { name: 'Left hand' })
  await hand.getByText('C', { exact: true }).first().waitFor()
  assert.equal(await hand.getByText('E', { exact: true }).count(), 0)
  await chooseInWindow(page, 'Names of the notes')
  await page.keyboard.press('Escape')
  await hand.getByText('E', { exact: true }).first().waitFor()

  await hand.getByRole('button', { name: 'Play this' }).click()
  await hand.getByRole('button', { name: 'Inversions' }).click()
  // The way that is written is marked, and a press on another puts it there.
  assert.equal(
    await hand
      .getByRole('button', { name: /Root position/ })
      .getAttribute('aria-current'),
    'true',
  )
  await hand.getByRole('button', { name: /^Write C, 1st inversion/ }).click()
  const score = await savedScore(page, 'Ode to Joy')
  const at = { part: 0, staff: 1, measure: 0, voice: 0, event: 0 }
  assert.deepEqual(
    eventAt(score, at).notes.map(({ step }) => step),
    ['E', 'G', 'C'],
  )
  assert.deepEqual(errors, [])
})

test('beside a page with a wide enough margin the fingering panel is on the margin, clear of the page, and a guitar’s score opens with it', async () => {
  const { page, errors } = await openApp()
  await page.setViewportSize({ width: 1920, height: 1000 })
  await openSample(page, 'Study in A minor')
  await page.locator('.fretboard').waitFor()
  const [paper, panel] = await Promise.all(
    ['.page', '.side'].map((part) => page.locator(part).boundingBox()),
  )
  assert.ok(paper && panel)
  assert.ok(paper.x + paper.width <= panel.x)
  assert.deepEqual(errors, [])
})

test('the note worked on is brought out from under a panel that opens over it', async () => {
  const { page, errors } = await openApp()
  await page.setViewportSize({ width: 1180, height: 600 })
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('j')
  await page.keyboard.press('p')
  await page.locator('.hand-keys').waitFor()
  await page.waitForFunction(() => {
    const [note, panel] = ['.overlay .selected', '.side'].map((part) =>
      document.querySelector(part)?.getBoundingClientRect(),
    )
    return note && panel && note.bottom <= panel.top
  })
  assert.deepEqual(errors, [])
})

test('a chord is looked up from the commands with no panel open', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('Control+k')
  await page.keyboard.type('look up a chord')
  await page.keyboard.press('Enter')
  await page.getByLabel('Name of the chord').fill('Am7')
  await page.getByRole('button', { name: /^Play Am7, Root/ }).waitFor()
  assert.deepEqual(errors, [])
})

test('a piano’s chord is on the neck and in the tablature as one hand holds it, and notes that none holds have no fingers and say so', async () => {
  const { page, errors } = await openApp()
  const half = (...pitches: [Step, number][]): Event => ({
    duration: { base: 'half', dots: 0 },
    notes: pitches.map(([step, octave]) => ({ step, alter: 0, octave })),
  })
  const empty = newScore({
    id: 'chords',
    title: 'Chords',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 1,
  })
  const { score } = writeEvents(
    empty,
    { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 },
    [half(['C', 4], ['E', 4], ['G', 4]), half(['F', 2], ['A', 4], ['C', 6])],
  )
  await openWithTablature(page, score)
  await page.keyboard.press('p')
  await showAlso(page, 'guitar')
  const strip = page.getByRole('list', { name: 'Shapes' })
  await strip.waitFor()
  const C_MAJOR = 'Go to C, frets x x x 5 5 3'
  const TOO_FAR = 'Go to notes, frets 1 x x x 10 20, not one shape'
  assert.deepEqual((await shapesOver(page)).names, [C_MAJOR, TOO_FAR])
  assert.deepEqual(
    await page.locator('.systems .vf-tabnote').allTextContents(),
    ['553', '11020'],
  )
  const fingers = () =>
    page.locator('.fretboard .mark.now text').allTextContents()
  assert.deepEqual(await fingers(), ['3', '4', '1'])
  await strip.getByRole('button', { name: TOO_FAR }).click()
  await page.locator('.shapes li:nth-child(2)[aria-current]').waitFor()
  assert.deepEqual(await fingers(), ['', '', ''])
  await strip.getByText('Not one shape').waitFor()
  assert.deepEqual(errors, [])
})

test('two voices struck together are on the neck and in the tablature as one hand holds them', async () => {
  const { page, errors } = await openApp()
  const whole = (step: Step, octave: number): Event => ({
    duration: { base: 'whole', dots: 0 },
    notes: [{ step, alter: 0, octave }],
  })
  const empty = newScore({
    id: 'voices',
    title: 'Voices',
    instrument: 'guitar',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 1,
  })
  const start = { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 }
  const upper = writeEvents(empty, start, [whole('C', 4)]).score
  // Alone the lower note would be on the string of the upper one.
  const lower = { ...start, voice: 1 }
  const { score } = writeEvents(upper, lower, [whole('B', 3)])
  await openWithTablature(page, score)
  assert.deepEqual(
    await page.locator('.systems .vf-tabnote').allTextContents(),
    ['1', '4'],
  )
  await page.keyboard.press('p')
  await page.locator('.shapes [aria-current]').waitFor()
  assert.deepEqual((await shapesOver(page)).names, [
    'Go to notes, frets x x x 4 1 x',
  ])
  assert.equal(await page.getByText('Not one shape').count(), 0)
  // The upper note, which the cursor is on, is where the tablature has it.
  await page.getByRole('img', { name: 'Fretboard: string 2 fret 1' }).waitFor()
  assert.deepEqual(errors, [])
})

test('each row under the staff is switched on from the score’s sheet and kept after a reload', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const rows = [
    ['Guitar tab', '.vf-tabnote'],
    ['Recorder', '.vf-fingering'],
    ['Note names', '.vf-note-name'],
  ] as const
  const drawn = (kind: string) =>
    page.locator(`.systems svg >> nth=0 >> ${kind}`).first()
  const shown = (label: string) =>
    page
      .getByRole('group', { name: 'Show' })
      .getByRole('button', { name: label, exact: true })
  await page.getByRole('button', { name: 'More', exact: true }).click()
  for (const [label, kind] of rows) {
    assert.equal(await page.locator(kind).count(), 0)
    await shown(label).click()
    await drawn(kind).waitFor({ state: 'attached' })
  }
  await savedScore(page, 'Ode to Joy')
  await page.reload()
  await page.getByRole('button', { name: 'More', exact: true }).click()
  for (const [label, kind] of rows) {
    await drawn(kind).waitFor({ state: 'attached' })
    assert.equal(await shown(label).getAttribute('aria-pressed'), 'true')
  }
  assert.deepEqual(errors, [])
})

test('a click on the neck while editing moves the selected note along its string', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Study in A minor')
  for (const key of ['p', 'e']) await page.keyboard.press(key)
  const neck = page.getByRole('img', { name: /^Fretboard/ })
  await neck.locator('rect.pick:has(title:text-is("String 5, fret 3"))').click()
  assert.equal(
    await neck.getAttribute('aria-label'),
    'Fretboard: string 5 fret 3',
  )
  const score = await savedScore(page, 'Study in A minor')
  assert.deepEqual(firstVoice(score, 0)?.[0]?.notes, [
    { step: 'C', alter: 0, octave: 3, string: 5, fret: 3 },
  ])
  assert.equal(firstVoice(score, 0)?.[0]?.duration.base, 'eighth')
  assert.deepEqual(errors, [])
})

test("each mode's word is on the status line in its colour, and the cursor has that colour and a shape of its own", async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const shown: Awaited<ReturnType<typeof modeShown>>[] = []
  const enter = async (keys: string[], mark: string, paint: string) => {
    for (const key of keys) await page.keyboard.press(key)
    shown.push(await modeShown(page, mark, paint))
  }
  await enter([], '.selected', 'border-bottom-color')
  await enter(['e'], '.selected', 'background-color')
  await enter(['n'], '.cursor', 'border-left-color')
  await enter(['#'], '.slot', 'border-top-color')
  await enter(['m'], '.measure', 'outline-color')
  await enter(['Escape', 'w'], '.text-entry', 'border-top-color')
  await enter(['Escape', 'q'], '.text-entry', 'border-top-color')
  assert.deepEqual(
    shown.map(({ word, marks }) => [word, marks.join()]),
    [
      ['View', 'selected'],
      ['Edit', 'selected'],
      ['Notes', 'selected,cursor'],
      ['Fingers', 'selected,slot'],
      ['Measures', 'measure'],
      ['Words', 'selected'],
      ['Chords', 'selected'],
    ],
  )
  // View is grey and Normal the accent; the others are the accent turned.
  const [view, normal, ...turned] = shown
  assert.equal(view?.block, 'rgb(90, 88, 79)')
  assert.equal(view?.cursor, 'rgb(90, 88, 79)')
  assert.equal(normal?.block, 'rgb(168, 58, 34)')
  // The same colour, as a tint over the note.
  assert.equal(normal?.cursor, 'color(srgb 0.658824 0.227451 0.133333 / 0.16)')
  for (const mode of turned) assert.equal(mode.cursor, mode.block, mode.word)
  assert.equal(new Set(shown.map(({ block }) => block)).size, 7)
  assert.deepEqual(errors, [])
})

for (const [beside, kept] of [
  ['nothing', undefined],
  ['Fingering docked at the foot', 'bottom'],
  ['Fingering in a window', 'float'],
] as const) {
  test(`with ${beside} beside it, the music stays where it is on the screen through every change of mode, at the top, the middle, and the end of a score`, async () => {
    const { page, errors } = await openApp()
    if (kept) {
      await page.evaluate((at) => {
        localStorage.setItem(
          'gakufu.fingering',
          JSON.stringify({ wide: { at } }),
        )
      }, kept)
      await page.reload()
    }
    await page.locator('input[type=file]').setInputFiles(LONG_SCORE)
    await page.locator('.systems svg').first().waitFor()
    await laidOut(page)
    if (kept) await page.keyboard.press('p')
    for (const share of [0, 0.5, 1]) {
      // The selected note is left behind at the top as the page is scrolled.
      await page.locator('.sheet').evaluate((sheet, to) => {
        sheet.scrollTop = (sheet.scrollHeight - sheet.clientHeight) * to
      }, share)
      await laidOut(page)
      const before = await placesOnScreen(page)
      for (const { press, click, word } of THROUGH_THE_MODES) {
        const way = `${press ?? click} to ${word}, ${share} of the way down`
        if (press) await page.keyboard.press(press)
        else
          await page
            .getByRole('button', { name: click, exact: true })
            .first()
            .click()
        await page.locator('.status .mode', { hasText: word }).waitFor()
        assert.deepEqual(await placesOnScreen(page), before, way)
      }
    }
    assert.deepEqual(errors, [])
  })
}
