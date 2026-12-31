// Fingering, the modes and their keys, selecting, the bars, and the library.

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  eventAt,
  guitarStudy,
  newScore,
  odeToJoy,
  scoreToFile,
  setGlissando,
  setGraceNotes,
  setOrnament,
  setStaffCount,
  setTremolo,
  setTremoloToNext,
  writeEvents,
  type Event,
  type Note,
  type Score,
  type Step,
} from '@gakufu/core'
import { engine } from '@gakufu/test-browser'
import type { Download, Page } from 'playwright'
import { address, newContext } from './app.ts'
import { FOUR_ISSUES } from './fourIssues.ts'
import { laidOut } from './laidOut.ts'
import { keptOf, savedScore } from './savedScore.ts'
import {
  assertPageShown,
  chooseInWindow,
  clickAfter,
  firstLine,
  firstVoice,
  linkTo,
  melodyIn,
  minuetPages,
  minuetScore,
  newRecorderScore,
  openApp,
  openFrom,
  openPanel,
  openLink,
  openSample,
  openVersesAsText,
  playAt,
  showAlso,
  versesBox,
} from './editorPage.ts'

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
  await page.getByRole('button', { name: 'Options' }).click()
  await page.getByLabel('Guitar tablature').uncheck()
  // The first system is drawn again without its tablature staff.
  await page.waitForFunction(
    (before) =>
      (document.querySelector('.systems svg')?.innerHTML.length ?? before) <
      before * 0.8,
    withTab,
  )
  // Its word on the typed line brings the tablature back.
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

// The shapes over the neck, each as its button is named, with the one the
// hand holds and the one after it.
function shapesOver(page: Page) {
  return page
    .getByRole('list', { name: 'Shapes' })
    .getByRole('listitem')
    .evaluateAll((items) => {
      const names = items.map(
        (item) => item.querySelector('.play')?.getAttribute('aria-label') ?? '',
      )
      return {
        names,
        present: names[items.findIndex((item) => item.ariaCurrent === 'true')],
        next: names[items.findIndex((item) => item.matches('.next'))],
      }
    })
}

// Waits for the music to be in one measure's shape with another marked as the
// next. Both are looked for at once, since the music goes on meanwhile.
function playsThrough(page: Page, nth: number, next: string): Promise<void> {
  return page
    .locator(`.shapes:has(li:nth-child(${nth})[aria-current]) li.next`)
    .getByRole('button', { name: next })
    .waitFor()
}

// How many marks of each kind are on the neck.
async function marksOnNeck(page: Page) {
  const count = (kind: string) =>
    page.locator(`.fretboard .mark${kind}`).count()
  return {
    now: await count('.now'),
    hand: await count('.hand'),
    next: await count('.next'),
    stays: await count('.stays'),
  }
}

const AM = 'Go to Am, frets x 0 2 2 1 0'
const C = 'Go to C, frets x 3 2 0 1 0'
const G = 'Go to G, frets 3 x 0 0 0 3'
const EM = 'Go to Em, frets 0 x 2 0 0 0'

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
  const playing = page.getByText(/^Playing/)
  await playing.waitFor()
  await page.keyboard.press('Control+k')
  await page.keyboard.type('delete measure')
  await page.keyboard.press('Enter')
  await page.getByText('Measure 15 of 15').waitFor()
  assert.ok(await playing.isVisible())
  await page.locator('.now-and-next [aria-current]').waitFor()
  assert.deepEqual(errors, [])
})

// The study with a mark of each kind that plays more notes than are written,
// all in its first two measures.
function markedStudy(): Score {
  const at = (measure: number, event: number) => ({
    part: 0,
    staff: 0,
    measure,
    voice: 0,
    event,
  })
  const pitch = { step: 'E', alter: 0, octave: 5 } as const
  let score = setGraceNotes(guitarStudy(), at(0, 0), { pitches: [pitch] })
  score = setGraceNotes(score, at(1, 0), { pitches: [pitch], slashed: true })
  score = setOrnament(score, [at(0, 1)], { kind: 'trill' })
  score = setTremolo(score, [at(0, 2)], 3)
  score = setTremoloToNext(score, at(0, 3), 2)
  return setGlissando(score, at(0, 5), 'straight')
}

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

// Opens a score from a file with its tablature shown.
async function openWithTablature(page: Page, score: Score): Promise<void> {
  const parts = score.parts.map((part) => ({ ...part, showTab: true }))
  await page.locator('input[type=file]').setInputFiles({
    name: 'score.gakufu',
    mimeType: 'application/json',
    buffer: Buffer.from(scoreToFile({ ...score, parts })),
  })
  await page.locator('.systems .vf-tabnote').first().waitFor()
}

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

test('each row under the staff is switched on from “This score” and kept after a reload', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const rows = [
    ['Guitar tablature', '.vf-tabnote'],
    ['Recorder fingerings', '.vf-fingering'],
    ['Note names', '.vf-note-name'],
  ] as const
  const drawn = (kind: string) =>
    page.locator(`.systems svg >> nth=0 >> ${kind}`).first()
  await page.getByRole('button', { name: 'Options' }).click()
  for (const [label, kind] of rows) {
    assert.equal(await page.locator(kind).count(), 0)
    await page.getByLabel(label).check()
    await drawn(kind).waitFor({ state: 'attached' })
  }
  await savedScore(page, 'Ode to Joy')
  await page.reload()
  await page.getByRole('button', { name: 'Options' }).click()
  for (const [label, kind] of rows) {
    await drawn(kind).waitFor({ state: 'attached' })
    assert.equal(await page.getByLabel(label).isChecked(), true)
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

// The mode's word and the colour of its block, and what marks the cursor
// on the page: the kinds of marks laid over the music, and the colour the
// first of a kind is drawn in.
function modeShown(page: Page, mark: string, paint: string) {
  return page.evaluate(
    (read) => {
      const block = document.querySelector('.status .mode')
      const marks = [...document.querySelectorAll('.overlay > div')]
      const cursor = document.querySelector(`.music ${read.mark}`)
      if (!block || !cursor) throw new Error(`The page has no ${read.mark}`)
      return {
        word: block.textContent ?? '',
        block: getComputedStyle(block).backgroundColor,
        marks: [...new Set(marks.map(({ className }) => className))],
        cursor: getComputedStyle(cursor).getPropertyValue(read.paint),
      }
    },
    { mark, paint },
  )
}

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
      ['Normal', 'selected'],
      ['Notes', 'selected,cursor'],
      ['Fingers', 'selected,slot'],
      ['Measures', 'measure'],
      ['Lyrics', 'selected'],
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

// Where the music is on the screen, with the first tool of the top bar and the
// Fingering window, once whatever was to move has.
function placesOnScreen(page: Page) {
  return page.evaluate(async () => {
    for (let frame = 0; frame < 3; frame += 1) {
      await new Promise(requestAnimationFrame)
    }
    const places = document.querySelectorAll(
      '.systems .system, .bar .play, .window',
    )
    return [...places].map((place) => {
      const { left, top } = place.getBoundingClientRect()
      return `${left.toFixed(1)} ${top.toFixed(1)}`
    })
  })
}

// A score of 332 measures.
const LONG_SCORE = fileURLToPath(
  new URL(
    '../../../../fixtures/musicxml/kralik-einleitung.mxl',
    import.meta.url,
  ),
)

// Every way from viewing to editing, from mode to mode, and back.
const THROUGH_THE_MODES: { press?: string; click?: string; word: string }[] = [
  { press: 'e', word: 'Normal' },
  { press: 'n', word: 'Notes' },
  { press: 'Escape', word: 'Normal' },
  { press: '#', word: 'Fingers' },
  { press: 'm', word: 'Measures' },
  { press: 'w', word: 'Lyrics' },
  { press: 'Escape', word: 'Normal' },
  { press: 'q', word: 'Chords' },
  { press: 'Escape', word: 'Normal' },
  { press: 'Escape', word: 'View' },
  { click: 'Edit', word: 'Normal' },
  { click: 'Notes', word: 'Notes' },
  { click: 'Measures', word: 'Measures' },
  { click: 'Lyrics', word: 'Lyrics' },
  { click: 'View', word: 'View' },
]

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
          await page.getByRole('button', { name: click, exact: true }).click()
        await page.locator('.status .mode', { hasText: word }).waitFor()
        assert.deepEqual(await placesOnScreen(page), before, way)
      }
    }
    assert.deepEqual(errors, [])
  })
}

test('the verses open as one text at the selected note, with the page where it was', async () => {
  const { page, errors } = await openApp()
  await page.locator('input[type=file]').setInputFiles(LONG_SCORE)
  await page.locator('.systems svg').first().waitFor()
  await laidOut(page)
  await page.locator('.sheet').evaluate((sheet) => {
    sheet.scrollTop = sheet.scrollHeight / 2
  })
  await laidOut(page)
  for (const key of ['e', 'w']) await page.keyboard.press(key)
  const before = await placesOnScreen(page)
  await page.keyboard.press('Shift+Enter')
  await versesBox(page).waitFor()
  assert.deepEqual(await placesOnScreen(page), before)
  assert.deepEqual(errors, [])
})

test('a mode begins at the first whole line on the screen where the selected note was scrolled off it', async () => {
  const { page, errors } = await openApp()
  await page.locator('input[type=file]').setInputFiles(LONG_SCORE)
  await page.locator('.systems svg').first().waitFor()
  await laidOut(page)
  await page.locator('.sheet').evaluate((sheet) => {
    sheet.scrollTop = sheet.scrollHeight / 2
  })
  await laidOut(page)
  await page.keyboard.press('e')
  const mark = await page.locator('.overlay .selected').boundingBox()
  const sheet = await page.locator('.sheet').boundingBox()
  assert.ok(mark && sheet)
  assert.ok(mark.y >= sheet.y)
  assert.ok(mark.y + mark.height <= sheet.y + sheet.height)
  assert.deepEqual(errors, [])
})

test('while viewing, the selected note has a band over its whole staff, and the editing bar is dimmed and says how to edit', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const band = await page.locator('.overlay .selected').boundingBox()
  const lines = await page.locator('.systems .vf-stave').first().boundingBox()
  assert.ok(band && lines)
  assert.ok(band.y < lines.y)
  assert.ok(band.y + band.height > lines.y + lines.height)
  const notes = page.getByRole('button', { name: 'Notes', exact: true })
  assert.equal(await notes.getAttribute('aria-disabled'), 'true')
  await notes.click({ force: true })
  await page.getByText('Viewing. E to edit.').waitFor()
  assert.deepEqual(errors, [])
})

test('what was said of a key goes as the next one opens a panel', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  for (const key of ['e', '&']) await page.keyboard.press(key)
  const said = page.getByText('& does nothing in Normal.')
  await said.waitFor()
  await page.keyboard.press('p')
  await page.locator('.window').waitFor()
  await said.waitFor({ state: 'detached' })
  assert.deepEqual(errors, [])
})

test('five notes are fingered with five keys, and the numbers are drawn over the right hand', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  for (const key of ['e', '#', '3', '3', '4', '5', '5']) {
    await page.keyboard.press(key)
  }
  const drawn = await page.evaluate(() => {
    const system = document.querySelector('.systems svg')
    const block = document.querySelector('.status .mode')
    if (!system || !block) throw new Error('The page has no score')
    const numbers = [
      ...system.querySelectorAll<SVGTextElement>('.vf-finger text'),
    ]
    const heads = [
      ...system.querySelectorAll<SVGTextElement>('.vf-notehead text'),
    ]
    const [line] = system.querySelectorAll('.vf-stave path')
    const top = Number(line?.getAttribute('d')?.split(/[ L]/)[1])
    // The middle of what a text takes of its line. The middle of its box
    // is another place in Firefox, whose box is as wide as the ink.
    const middle = (text: SVGTextElement) =>
      Number(text.getAttribute('x')) + text.getComputedTextLength() / 2
    return {
      numbers: numbers.map((number) => number.textContent),
      // From the line's upper edge, in whole pixels.
      over: numbers.map((number) =>
        Math.floor(top - Number(number.getAttribute('y'))),
      ),
      // Whether each number's middle is within a pixel of a head's.
      overHead: numbers.map((number) =>
        heads.some((head) => Math.abs(middle(head) - middle(number)) <= 1),
      ),
      fill: numbers.map((number) => getComputedStyle(number).fill),
      block: getComputedStyle(block).backgroundColor,
    }
  })
  assert.deepEqual(drawn.numbers, ['3', '3', '4', '5', '5'])
  // Half a space clear of the staff, or of a stem that reaches out of it,
  // as the stems of the two Gs do.
  assert.deepEqual(drawn.over, [5, 5, 5, 10, 10])
  assert.deepEqual(drawn.overHead, [true, true, true, true, true])
  // Every number is in the mode's colour while the mode is on.
  assert.deepEqual(
    drawn.fill,
    Array.from({ length: 5 }, () => drawn.block),
  )
  assert.equal(
    await page.locator('.status .mode-detail').textContent(),
    'right hand, above',
  )
  await page.keyboard.press('Escape')
  assert.equal(
    await page
      .locator('.systems .vf-finger text')
      .first()
      .evaluate((number) => getComputedStyle(number).fill),
    'rgb(0, 0, 0)',
  )
  const score = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(
    [...(firstVoice(score, 0) ?? []), ...(firstVoice(score, 1) ?? [])].map(
      (event) => event.notes[0]?.finger,
    ),
    [3, 3, 4, 5, 5, undefined, undefined, undefined],
  )
  assert.deepEqual(errors, [])
})

test('a chord shows where its next number goes, clear of the ones it has', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  for (const key of ['e', 'j', '#', '5']) await page.keyboard.press(key)
  const slot = await page.locator('.overlay .slot').boundingBox()
  const number = await page.locator('.systems .vf-finger text').boundingBox()
  assert.ok(slot && number)
  // The left hand's numbers stand under the staff.
  assert.ok(slot.y > number.y + number.height / 2)
  await page.keyboard.press('3')
  await page.keyboard.press('1')
  assert.equal(await page.locator('.systems .vf-finger text').count(), 3)
  assert.deepEqual(errors, [])
})

test('a guitar note with a fretting finger is marked no wider than its head and its stem', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Study in A minor')
  for (const key of ['e', '#', '0', 'h']) await page.keyboard.press(key)
  const mark = await page.locator('.overlay .selected').boundingBox()
  assert.ok(mark)
  assert.ok(mark.width < 40, `the mark is ${mark.width} wide`)
  assert.deepEqual(errors, [])
})

test('a typed line says what Enter will do, does it, and Escape cancels one, each leaving the mode as it was', async () => {
  const { page, errors } = await openApp()
  await newRecorderScore(page, 'Typed line')
  const mode = page.locator('.status .mode')
  await page.keyboard.press('n')
  await page.keyboard.press(':')
  const line = page.getByRole('combobox', { name: 'Typed line' })
  await line.waitFor()
  const says = page.locator('.typed-line output')
  await page.keyboard.type('time 7')
  assert.equal(
    await says.textContent(),
    'After “time” comes one of 2/4, 3/4, 4/4, 5/4, 6/4, 2/2, 3/8, 6/8, 9/8, 12/8.',
  )
  await page.keyboard.press('Backspace')
  await page.keyboard.type('3/4')
  assert.equal(await says.textContent(), 'Enter: Time from here: 3/4')
  await page.keyboard.press('Enter')
  assert.equal(await line.count(), 0)
  assert.equal(await mode.textContent(), 'Notes')
  // The keys are the mode's again: G writes a note.
  await page.keyboard.press('g')

  await page.keyboard.press(':')
  await page.keyboard.type('key d')
  assert.equal(
    await says.textContent(),
    'Enter: Key from here: D major, B minor',
  )
  await page.keyboard.press('Escape')
  assert.equal(await line.count(), 0)
  assert.equal(await mode.textContent(), 'Notes')

  await page.keyboard.press(':')
  await page.keyboard.type('mf')
  assert.equal(await says.textContent(), 'Enter: Dynamic: mf')
  await page.keyboard.press('Enter')
  assert.equal(await line.count(), 0)
  assert.equal(await mode.textContent(), 'Notes')

  const score = await savedScore(page, 'Typed line')
  assert.deepEqual(score.measures[0]?.time, { beats: 3, beatType: 4 })
  // The key was typed and cancelled: it is the new score's own still.
  assert.deepEqual(score.measures[0]?.key, { fifths: 0, mode: 'major' })
  assert.deepEqual(
    firstVoice(score, 0)?.map(({ notes }) => notes[0]?.step),
    ['G', undefined, undefined],
  )
  assert.equal(firstVoice(score, 0)?.[0]?.dynamic, 'mf')
  assert.deepEqual(errors, [])
})

test('the typed line completes as a shell does: Tab takes what fits best, the arrows choose, and Enter does it with no note moving', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const places = () =>
    page
      .locator('.systems .vf-notehead')
      .evaluateAll((heads) =>
        heads.map((head) => head.getBoundingClientRect().top),
      )
  const before = await places()
  await page.keyboard.press(':')
  const line = page.getByRole('combobox', { name: 'Typed line' })
  const offers = page.locator('.typed-line [role=option]')
  const chosen = page.locator('.typed-line [aria-selected=true] .title')
  // With nothing typed it shows a few things that it takes.
  assert.equal(await offers.first().locator('.title').textContent(), 'Staccato')

  await page.keyboard.type('stac')
  assert.equal(await chosen.textContent(), 'Staccato')
  await page.keyboard.press('Tab')
  assert.equal(await line.inputValue(), 'staccato')
  assert.deepEqual(await places(), before)
  await page.keyboard.press('Enter')
  const first = async () =>
    firstVoice(await savedScore(page, 'Ode to Joy'), 0)?.[0]
  assert.deepEqual((await first())?.articulations, ['staccato'])
  assert.deepEqual(await places(), before)

  // What was used is first now, and what asks takes its answer after its name.
  await page.keyboard.press(':')
  assert.equal(await offers.first().locator('.title').textContent(), 'Staccato')
  await page.keyboard.type('fing')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Tab')
  assert.equal(await line.inputValue(), 'finger ')
  await page.keyboard.type('3')
  await page.keyboard.press('Enter')
  assert.equal((await first())?.notes[0]?.finger, 3)
  assert.equal(await line.count(), 0)

  // Where the note is low on the page the line stands over the page's head.
  await page.keyboard.press('End')
  const low = await places()
  await page.keyboard.press(':')
  await page.keyboard.type('stac')
  const mark = await page.locator('.overlay .selected').boundingBox()
  const box = await page.locator('.typed-line').boundingBox()
  assert.ok(mark && box && box.y + box.height <= mark.y)
  assert.deepEqual(await places(), low)
  assert.deepEqual(errors, [])
})

test('when the page cannot be drawn, it says so and the score is saved as it was left', async () => {
  const { page } = await openApp()
  await newRecorderScore(page, 'Stopped')
  await page.keyboard.press('n')
  await page.keyboard.press('g')
  // The browser itself fails while the typed line is drawn.
  await page.evaluate(() => {
    const { trim } = String.prototype
    String.prototype.trim = function () {
      if (this.includes('fail here')) throw new Error('This was meant to fail')
      return trim.call(this)
    }
  })
  await page.keyboard.press(':')
  await page.keyboard.type('fail here')
  const said = page.getByRole('alert')
  await said.getByText('Gakufu has stopped').waitFor()
  const score = await savedScore(page, 'Stopped')
  assert.equal(firstVoice(score, 0)?.[0]?.notes[0]?.step, 'G')
  await said.getByRole('button', { name: 'Reload the page' }).click()
  await page.locator('.systems svg').first().waitFor()
  assert.equal(await page.getByRole('alert').count(), 0)
})

test('a Shift-click shows the same selecting block as V does, and a click while selecting is held on takes all up to it', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const shown = () =>
    page.locator('.status :is(.mode, .mode-detail)').allTextContents()
  const { melody } = await firstLine(page)
  const [third, fifth] = [melody[2], melody[4]]
  assert.ok(third && fifth)
  await page.keyboard.down('Shift')
  await page.mouse.click(third.x, third.y)
  await page.keyboard.up('Shift')
  assert.deepEqual(await shown(), ['Select', '3 notes'])
  const select = page.getByRole('button', { name: 'Select', exact: true })
  assert.equal(await select.getAttribute('aria-pressed'), 'false')
  // A plain arrow ends a selection that Shift made, and moves.
  await page.keyboard.press('ArrowRight')
  assert.deepEqual(await shown(), ['Normal'])
  await page.keyboard.press('Home')
  for (const key of ['v', 'l', 'l']) await page.keyboard.press(key)
  assert.deepEqual(await shown(), ['Select', '3 notes'])
  await page.mouse.click(fifth.x, fifth.y)
  assert.deepEqual(await shown(), ['Select', '5 notes'])
  assert.equal(await select.getAttribute('aria-pressed'), 'true')
  await select.click()
  assert.deepEqual(await shown(), ['Normal'])
  assert.deepEqual(errors, [])
})

test('while V holds selecting on, a drag up from a note, a double click, and a drag to the other staff keep what is selected and move no note', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const detail = page.locator('.status .mode-detail')
  const { melody, leftHand } = await firstLine(page)
  const [third, sixth, chord] = [melody[2], melody[5], leftHand.at(-1)]
  assert.ok(third && sixth && chord)
  await page.keyboard.press('v')
  await page.mouse.move(third.x, third.y)
  await page.mouse.down()
  await page.mouse.move(third.x, third.y - 20, { steps: 4 })
  await page.mouse.up()
  assert.equal(await detail.textContent(), '3 notes')
  assert.equal(
    await page.getByRole('button', { name: 'Undo' }).isDisabled(),
    true,
  )
  // The sixth note is in the second measure, which is taken to its end.
  await page.mouse.dblclick(sixth.x, sixth.y)
  assert.equal(await detail.textContent(), '8 notes')
  await page.mouse.move(sixth.x, sixth.y)
  await page.mouse.down()
  await page.mouse.move(chord.x, chord.y, { steps: 4 })
  await page.mouse.up()
  // Over the left hand's last chord of the line, the melody is selected up to
  // the note over it.
  assert.equal(await detail.textContent(), '20 notes')
  assert.equal(await page.locator('.status .mode').textContent(), 'Select')
  assert.deepEqual(errors, [])
})

test('Escape in a lyric box keeps the word, and a click on another note moves the box there', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const mode = page.locator('.status .mode')
  await page.keyboard.press('e')
  await page.keyboard.press('w')
  await page.keyboard.type('Freu')
  // The overlay lies over the notes, so the click is made at the note's
  // place whatever is on top.
  await page.locator('.systems .vf-notehead').nth(2).click({ force: true })
  assert.equal(await mode.textContent(), 'Lyrics')
  await page.keyboard.type('de')
  await page.keyboard.press('Escape')
  assert.equal(await mode.textContent(), 'Normal')
  const score = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(
    firstVoice(score, 0)?.map(({ lyrics }) => lyrics?.[0]?.text),
    ['Freu', undefined, 'de', undefined],
  )
  assert.deepEqual(errors, [])
})

test('a lyric box clicked over to the other staff is empty, and each staff keeps its own word', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  await page.keyboard.press('w')
  await page.keyboard.type('Freu')
  // The first event of the lower staff: the chord under the first note.
  const { x, y } = await page.evaluate(() => {
    const [upper, lower] = document.querySelectorAll('.systems .vf-stave')
    const head = document.querySelector('.systems .vf-notehead')
    if (!upper || !lower || !head) throw new Error('The page has no staves')
    const under = lower.getBoundingClientRect()
    const note = head.getBoundingClientRect()
    return { x: note.x + note.width / 2, y: under.y + under.height / 2 }
  })
  await page.mouse.click(x, y)
  const box = page.getByRole('textbox', { name: 'Lyric, verse 1' })
  assert.equal(await box.inputValue(), '')
  await page.keyboard.type('Bass')
  await page.keyboard.press('Escape')
  const score = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(
    score.parts[0]?.staves.map(({ measures }) =>
      measures[0]?.voices[0]?.events[0]?.lyrics?.map(({ text }) => text),
    ),
    [['Freu'], ['Bass']],
  )
  assert.deepEqual(errors, [])
})

test('a word undone from the button is undone in the lyric box too', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  await page.keyboard.press('w')
  await page.keyboard.type('Freu de')
  await page.keyboard.press('Shift+Tab')
  const box = page.getByRole('textbox', { name: 'Lyric, verse 1' })
  assert.equal(await box.inputValue(), 'Freu')
  await box.fill('Tag')
  await page.getByRole('button', { name: 'Undo' }).click()
  assert.equal(await box.inputValue(), 'Freu')
  await box.press('Escape')
  const score = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(
    firstVoice(score, 0)?.map(({ lyrics }) => lyrics?.[0]?.text),
    ['Freu', 'de', undefined, undefined],
  )
  assert.deepEqual(errors, [])
})

// A tune in 3/4 to put words under: G, then A and B under a slur; A, G,
// and a G tied over the barline; the note it is tied to, a rest, and E; a
// long D. Eight of its notes start a sound.
function tuneToSing(): Score {
  const note = (step: Step, more: Partial<Event> = {}): Event => ({
    duration: { base: 'quarter', dots: 0 },
    notes: [{ step, alter: 0, octave: 4 }],
    ...more,
  })
  const tied = note('G')
  const measures: Event[][] = [
    [note('G'), note('A', { slurStart: true }), note('B', { slurEnd: true })],
    [
      note('A'),
      note('G'),
      { ...tied, notes: tied.notes.map((g) => ({ ...g, tieToNext: true })) },
    ],
    [note('G'), { ...note('G'), notes: [] }, note('E')],
    [{ ...note('D'), duration: { base: 'half', dots: 1 } }],
  ]
  const score = newScore({
    id: 'sung',
    title: 'Sung',
    instrument: 'recorder',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 3, beatType: 4 },
    measures: measures.length,
  })
  return {
    ...score,
    parts: score.parts.map((part) => ({
      ...part,
      staves: part.staves.map((staff) => ({
        measures: staff.measures.map((measure, index) => ({
          ...measure,
          voices: [{ events: measures[index] ?? [] }],
        })),
      })),
    })),
  }
}

async function openTuneToSing(page: Page): Promise<void> {
  await page.locator('input[type=file]').setInputFiles({
    name: 'sung.gakufu',
    mimeType: 'application/json',
    buffer: Buffer.from(scoreToFile(tuneToSing())),
  })
  await page.locator('.systems svg').first().waitFor()
  await page.keyboard.press('e')
}

// The first voice's words in a verse, a measure at a time: 'ly,' is a
// syllable, 'Ho-' one whose word goes on, and '.' a note or rest with none.
async function wordsSaved(page: Page, verse = 1): Promise<string> {
  const score = await savedScore(page, 'Sung')
  return (score.parts[0]?.staves[0]?.measures ?? [])
    .map(({ voices }) =>
      (voices[0]?.events ?? [])
        .map(({ lyrics }) => {
          const lyric = lyrics?.find((found) => found.verse === verse)
          return lyric ? lyric.text + (lyric.hyphenAfter ? '-' : '') : '.'
        })
        .join(' '),
    )
    .join(' | ')
}

const NO_WORDS = '. . . | . . . | . . . | .'

test('two verses pasted as text are split and held along the slurs by a button each, drawn before they are kept, and kept as one change', async () => {
  const { page, errors } = await openApp()
  await openTuneToSing(page)
  await openVersesAsText(page)
  await page.keyboard.insertText(
    'Holy, holy are you, Lord\n\nGlory, glory to your name',
  )
  const fit = page.locator('.verse-text output')
  assert.equal(
    await fit.textContent(),
    'Verse 1 stops 3 notes before the last. ' +
      'Verse 2 stops 3 notes before the last.',
  )
  await page.getByRole('button', { name: 'Split words' }).click()
  await page.getByRole('button', { name: 'Hold along slurs' }).click()
  assert.equal(
    await versesBox(page).inputValue(),
    'Ho-ly,_ ho-ly are you, Lord\n\nGlo-ry,_ glo-ry to your name',
  )
  assert.equal(
    await fit.textContent(),
    'Verse 1 fills all 8 notes. Verse 2 fills all 8 notes.',
  )
  const drawn = await page.locator('.systems text').allTextContents()
  assert.deepEqual(
    drawn.filter((text) => /^[A-Za-z,]+$/.test(text)).toSorted(),
    [
      ...['Glo', 'Ho', 'Lord', 'are', 'glo', 'ho', 'ly', 'ly,'],
      ...['name', 'ry', 'ry,', 'to', 'you,', 'your'],
    ],
  )

  await page.keyboard.press('Control+Enter')
  assert.equal(await page.locator('.verse-text').count(), 0)
  assert.equal(
    await wordsSaved(page, 1),
    'Ho- ly, . | ho- ly are | . . you, | Lord',
  )
  assert.equal(
    await wordsSaved(page, 2),
    'Glo- ry, . | glo- ry to | . . your | name',
  )
  await page.keyboard.press('Escape')
  await page.keyboard.press('u')
  assert.equal(await wordsSaved(page, 1), NO_WORDS)
  assert.equal(await wordsSaved(page, 2), NO_WORDS)
  assert.deepEqual(errors, [])
})

test('a syllable held in the verses’ text under no slur has its line drawn, and is held when the text is opened again', async () => {
  const { page, errors } = await openApp()
  await openTuneToSing(page)
  await openVersesAsText(page)
  await page.keyboard.type('Oh my love_ is')
  await page.keyboard.press('Control+Enter')
  assert.equal(await page.locator('.systems .vf-extender').count(), 1)
  assert.equal(await page.locator('.systems .vf-slur').count(), 1)
  await page.keyboard.press('Shift+Enter')
  assert.equal(await versesBox(page).inputValue(), 'Oh my love_ is')
  assert.deepEqual(errors, [])
})

test('a mistake in the middle of a verse is mended in its text, where the caret’s note is the selected one, and Escape leaves the words as they were', async () => {
  const { page, errors } = await openApp()
  await openTuneToSing(page)
  await openVersesAsText(page)
  await page.keyboard.type('Ho-ly, ho-ly are you, Lord')
  await page.keyboard.press('Control+Enter')
  const early = 'Ho- ly, ho- | ly are you, | . . Lord | .'
  assert.equal(await wordsSaved(page), early)

  // From the note box, Shift+Enter opens the same text.
  await page.keyboard.press('Shift+Enter')
  assert.equal(await versesBox(page).inputValue(), 'Ho-ly, ho-ly are you, Lord')
  await clickAfter(page, 'Ho-ly,')
  assert.equal(
    await page.locator('.status .place').textContent(),
    'Measure 1 of 4',
  )
  await page.keyboard.type('_')
  assert.equal(
    await page.locator('.verse-text output').textContent(),
    'Verse 1 fills all 8 notes.',
  )
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('.verse-text').count(), 0)
  assert.equal(await wordsSaved(page), early)

  await page.keyboard.press('Shift+Enter')
  await clickAfter(page, 'Ho-ly,')
  await page.keyboard.type('_')
  await page.getByRole('button', { name: 'Keep' }).click()
  assert.equal(
    await wordsSaved(page),
    'Ho- ly, . | ho- ly are | . . you, | Lord',
  )
  assert.deepEqual(errors, [])
})

test('over the verses’ text Help opens at what its marks mean, and Escape then goes back to the text, and out of it with the words as they were', async () => {
  const { page, errors } = await openApp()
  await openTuneToSing(page)
  await openVersesAsText(page)
  await page.keyboard.type('Ho-ly')
  const status = page.locator('.status')
  assert.equal(await status.locator('.mode').textContent(), 'Lyrics · As text')
  assert.equal(
    await status.locator('.said').textContent(),
    'Ctrl+Enter keeps. Esc cancels.',
  )
  await page.getByRole('button', { name: 'Help', exact: true }).click()
  const entry = page.locator('#help-words[open]')
  await entry.waitFor()
  assert.match((await entry.textContent()) ?? '', /_ holds a syllable/)
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('#help').isVisible(), false)
  assert.equal(await versesBox(page).inputValue(), 'Ho-ly')
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('.verse-text').count(), 0)
  assert.equal(await status.locator('.mode').textContent(), 'Lyrics')
  assert.equal(await wordsSaved(page), NO_WORDS)
  assert.deepEqual(errors, [])
})

test('Alt with an arrow moves a verse’s words, from the note on, a note later or earlier, and says why when it cannot', async () => {
  const { page, errors } = await openApp()
  await openTuneToSing(page)
  await openVersesAsText(page)
  await page.keyboard.type('Ho-ly, ho-ly are you')
  await page.keyboard.press('Control+Enter')
  await page.locator('.systems .vf-notehead').nth(2).click({ force: true })
  const box = page.getByRole('textbox', { name: 'Lyric, verse 1' })
  assert.equal(await box.inputValue(), 'ho-')

  await page.keyboard.press('Alt+ArrowRight')
  assert.equal(await box.inputValue(), '')
  assert.equal(await wordsSaved(page), 'Ho- ly, . | ho- ly are | . . you | .')
  await page.keyboard.press('Alt+ArrowLeft')
  assert.equal(await box.inputValue(), 'ho-')
  assert.equal(await wordsSaved(page), 'Ho- ly, ho- | ly are you | . . . | .')
  await page.keyboard.press('Alt+ArrowLeft')
  assert.equal(
    await page.locator('.status .notice').textContent(),
    'The note before has a word. Remove it first.',
  )
  assert.equal(await wordsSaved(page), 'Ho- ly, ho- | ly are you | . . . | .')
  // A key of the box is done from the command list too.
  await page.getByRole('button', { name: 'Commands' }).click()
  await page.keyboard.type('Next verse')
  await page.keyboard.press('Enter')
  await page.getByRole('textbox', { name: 'Lyric, verse 2' }).waitFor()
  assert.deepEqual(errors, [])
})

test('in a lyric box Space passes a note tied from the one before, typing takes the place of the word a note has, and Down at a new verse starts under the first word', async () => {
  const { page, errors } = await openApp()
  await openTuneToSing(page)
  await page.locator('.systems .vf-notehead').nth(5).click({ force: true })
  await page.keyboard.press('w')
  await page.keyboard.type('long ago')
  await page.keyboard.press('Enter')
  assert.equal(await wordsSaved(page), '. . . | . . long | . . ago | .')

  await page.keyboard.press('w')
  await page.keyboard.type('now')
  await page.keyboard.press('ArrowDown')
  const second = page.getByRole('textbox', { name: 'Lyric, verse 2' })
  assert.equal(await second.inputValue(), '')
  assert.equal(
    await page.locator('.status .place').textContent(),
    'Measure 2 of 4',
  )
  await page.keyboard.type('far')
  await page.keyboard.press('Enter')
  assert.equal(await wordsSaved(page, 1), '. . . | . . long | . . now | .')
  assert.equal(await wordsSaved(page, 2), '. . . | . . far | . . . | .')
  assert.deepEqual(errors, [])
})

test('in a lyric box Space and a hyphen over the word that is there leave it, a hyphen is put after it once, and what comes by Undo or a move is replaced by typing', async () => {
  const { page, errors } = await openApp()
  await openTuneToSing(page)
  await openVersesAsText(page)
  await page.keyboard.type('A ma-zing grace')
  await page.keyboard.press('Control+Enter')
  await page.locator('.systems .vf-notehead').first().click({ force: true })
  const box = page.getByRole('textbox', { name: 'Lyric, verse 1' })
  assert.equal(await box.inputValue(), 'A')
  await page.keyboard.press('Space')
  assert.equal(await box.inputValue(), 'ma-')
  await page.locator('.systems .vf-notehead').nth(1).click({ force: true })
  await page
    .getByRole('button', { name: 'Carry word on with a hyphen' })
    .click()
  assert.equal(await box.inputValue(), 'zing')
  assert.equal(await wordsSaved(page), 'A ma- zing | grace . . | . . . | .')
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('-')
  assert.equal(await box.inputValue(), 'ma-')
  assert.equal(await wordsSaved(page), 'A- ma- zing | grace . . | . . . | .')

  await page.keyboard.press('Alt+ArrowRight')
  await page.keyboard.press('Alt+ArrowLeft')
  assert.equal(await box.inputValue(), 'ma-')
  await page.keyboard.type('mi ')
  assert.equal(await wordsSaved(page), 'A- mi zing | grace . . | . . . | .')
  // A box that was emptied is passed as empty.
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Space')
  assert.equal(await wordsSaved(page), 'A- mi . | grace . . | . . . | .')
  assert.deepEqual(errors, [])
})

test('in a chord symbol’s box Space over the symbol that is there goes to the next note and leaves it', async () => {
  const { page, errors } = await openApp()
  await openTuneToSing(page)
  await page.keyboard.press('q')
  const box = page.getByRole('textbox', { name: 'Chord symbol' })
  await page.keyboard.type('Am7')
  await page.keyboard.press('Tab')
  assert.equal(await box.inputValue(), '')
  await page.keyboard.press('Shift+Tab')
  assert.equal(await box.inputValue(), 'Am7')
  await page.keyboard.press('Space')
  assert.equal(await box.inputValue(), '')
  await page.keyboard.press('Shift+Tab')
  assert.equal(await box.inputValue(), 'Am7')
  assert.deepEqual(errors, [])
})

test('the words of an open text are kept when the score is left, reloaded, or saved as a copy, and go again when the text is cancelled', async () => {
  const { page, errors } = await openApp()
  await openTuneToSing(page)
  await openVersesAsText(page)
  await page.keyboard.type('Ho-ly')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.keyboard.press('Control+s'),
  ])
  assert.match(await readFile(await download.path(), 'utf8'), /"text":"Ho"/)
  assert.equal(await page.locator('.verse-text').count(), 0)

  await page.keyboard.press('Shift+Enter')
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' ho-ly')
  assert.equal(await wordsSaved(page), 'Ho- ly ho- | ly . . | . . . | .')
  await page.keyboard.press('Escape')
  assert.equal(await wordsSaved(page), 'Ho- ly . | . . . | . . . | .')

  await page.keyboard.press('Shift+Enter')
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' Lord')
  await page.reload()
  await page.locator('.systems svg').first().waitFor()
  assert.equal(await wordsSaved(page), 'Ho- ly Lord | . . . | . . . | .')

  await page.keyboard.press('e')
  await openVersesAsText(page)
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' God')
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('searchbox').waitFor()
  assert.equal(await wordsSaved(page), 'Ho- ly Lord | God . . | . . . | .')
  assert.deepEqual(errors, [])
})

test('a library stored before syllables said how long they are held has each held along its slur when it is next opened', async () => {
  const context = await newContext()
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const tune = tuneToSing()
  const [part] = tune.parts
  const [staff] = part?.staves ?? []
  const [first, ...others] = staff?.measures ?? []
  const [start, slurred, last] = first?.voices[0]?.events ?? []
  assert.ok(part && first && start && slurred && last)
  const sung = { ...slurred, lyrics: [{ verse: 1, text: 'oh' }] }
  const measures = [{ ...first, voices: [{ events: [start, sung, last] }] }]
  const stored = {
    ...tune,
    schemaVersion: 2,
    parts: [{ ...part, staves: [{ measures: [...measures, ...others] }] }],
  }
  await page.addInitScript((score) => {
    const request = indexedDB.open('gakufu', 3)
    request.onupgradeneeded = () => {
      for (const name of ['scores', 'sources', 'reports']) {
        request.result.createObjectStore(name, { keyPath: 'id' })
      }
      const { id, title } = score
      request.transaction
        ?.objectStore('scores')
        .put({ id, title, updated: 1, score })
    }
    request.onsuccess = () => request.result.close()
  }, stored)
  await page.goto(address)
  await page.getByRole('link', { name: /Sung/ }).click()
  await page.locator('.systems svg').first().waitFor()
  assert.equal(await page.locator('.systems .vf-extender').count(), 1)
  const kept = await savedScore(page, 'Sung')
  assert.equal(kept.schemaVersion, 7)
  assert.deepEqual(firstVoice(kept, 0)?.[1]?.lyrics, [
    { verse: 1, text: 'oh', heldOver: 1 },
  ])
  assert.deepEqual(errors, [])
})

test('a chord looked up and put in while the words are typed as text keeps them first, and the score goes on', async () => {
  const { page, errors } = await openApp()
  await openTuneToSing(page)
  await page.keyboard.press('p')
  await openVersesAsText(page)
  await page.keyboard.type('Ho-ly, ho-ly are you, dear Lord')
  await chooseInWindow(page, 'Look up a chord')
  await page.getByLabel('Name of the chord').fill('G')
  await page
    .locator('#look-up')
    .getByRole('combobox', { name: 'Instruments' })
    .selectOption('Recorder + Piano')
  await page
    .getByRole('button', { name: /^Insert/ })
    .first()
    .click()
  assert.equal(await page.locator('.verse-text').count(), 0)
  assert.equal(await page.locator('.systems svg').first().isVisible(), true)
  assert.match(await wordsSaved(page), /ly, ho- \| ly are you, \| \. \. dear/)
  assert.deepEqual(errors, [])
})

test('Escape does one thing: it closes the chord look-up, or an open menu, and the mode stays', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  for (const key of ['e', 'p', 'n']) await page.keyboard.press(key)
  const mode = page.locator('.status .mode')
  await chooseInWindow(page, 'Look up a chord')
  const lookUp = page.getByLabel('Name of the chord')
  await lookUp.fill('Am7')
  await lookUp.press('Escape')
  await lookUp.waitFor({ state: 'hidden' })
  assert.equal(await mode.textContent(), 'Notes')
  // The keys are the score's again.
  await page.keyboard.press('Escape')
  assert.equal(await mode.textContent(), 'Normal')

  await page.keyboard.press('n')
  await openPanel(page, 'Transpose')
  const menu = page.getByRole('heading', { name: 'Transpose', exact: true })
  await menu.waitFor()
  await page.keyboard.press('Escape')
  await menu.waitFor({ state: 'hidden' })
  assert.equal(await mode.textContent(), 'Notes')
  // Tab is the browser's, and nothing is said of it.
  await page.keyboard.press('Tab')
  assert.equal(await page.locator('.status .notice').count(), 0)
  await page.keyboard.press('Escape')
  assert.equal(await mode.textContent(), 'Normal')
  assert.deepEqual(errors, [])
})

test('on a window 1200 wide the editing bar is whole in every mode, and Normal says how to enter the first of them', async () => {
  const { page, errors } = await openApp()
  await page.setViewportSize({ width: 1200, height: 800 })
  await openSample(page, 'Ode to Joy')
  const bar = page.locator('.bar.edit')
  const lengths = page.getByRole('button', {
    name: /^Length: /,
    disabled: false,
  })
  const shown: [string | null, number, number][] = []
  for (const key of ['e', 'n', '#', 'm', 'w', 'Escape', 'q']) {
    await page.keyboard.press(key)
    shown.push([
      await page.locator('.status .mode').textContent(),
      await bar.evaluate((el) => el.scrollWidth - el.clientWidth),
      await lengths.count(),
    ])
  }
  assert.deepEqual(shown, [
    ['Normal', 0, 5],
    ['Notes', 0, 5],
    ['Fingers', 0, 0],
    ['Measures', 0, 5],
    ['Lyrics', 0, 0],
    ['Normal', 0, 5],
    ['Chords', 0, 0],
  ])
  await page.keyboard.press('Escape')
  await page.locator('.status .hint', { hasText: '? every key' }).waitFor()
  assert.deepEqual(errors, [])
})

// Settles once the bars are fitted to a new width, which is in the frame after
// the one in which it is seen.
function fitted(page: Page): Promise<void> {
  return page.evaluate(async () => {
    for (let frame = 0; frame < 3; frame += 1) {
      await new Promise(requestAnimationFrame)
    }
  })
}

test('the status line says a few key hints of the mode whole, as many as there is room for, and last the key that lists every other', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  for (const key of ['e', 'n']) await page.keyboard.press(key)
  const counts: number[] = []
  for (const width of [340, 540, 1440, 340]) {
    await page.setViewportSize({ width, height: 800 })
    await fitted(page)
    const { shown, isWhole } = await page
      .locator('.status')
      .evaluate((line) => ({
        shown: [...line.querySelectorAll('.hint')]
          .filter((hint) => hint.checkVisibility())
          .map((hint) => hint.textContent),
        isWhole: line.scrollWidth <= line.clientWidth,
      }))
    assert.equal(isWhole, true, `at ${width}`)
    counts.push(shown.length)
    if (width < 1440) continue
    assert.deepEqual(shown, [
      'A to G a note',
      ' · O stacks notes into a chord',
      ' · 0 a rest',
      ' · ? every key',
    ])
  }
  const [narrowest = 0, narrow = 0, , back] = counts
  assert.ok(narrowest <= narrow && narrow <= 4, String(counts))
  assert.equal(back, narrowest)
  assert.deepEqual(errors, [])
})

// The words that are seen on the top bar, from left to right.
function topWords(page: Page): Promise<string[]> {
  return page
    .locator(
      '.bar.top :not(.way-back) > :is(.icon + span, .issue-count > span)',
    )
    .evaluateAll((words) =>
      words
        .filter((word) => word.getBoundingClientRect().width > 1)
        .map((word) => word.firstChild?.textContent ?? ''),
    )
}

// The words the top bar can do without, the least needed first.
const LEAST_NEEDED = [
  ...['issues', 'Help', 'Commands', 'Full screen', 'Piano'],
  ...['Fingering', 'Options', 'View', 'Edit'],
]

test('the top bar is whole at every width with issues or none, and drops only the words there is no room for, the least needed first', async () => {
  const { page, errors } = await openApp()
  const bar = page.locator('.bar.top')
  for (const hasIssues of [false, true]) {
    if (hasIssues) {
      await page.getByRole('link', { name: 'Back to the library' }).click()
      await page.locator('input[type=file]').setInputFiles(FOUR_ISSUES)
      await bar.getByRole('button', { name: '4 issues' }).waitFor()
    } else await openSample(page, 'Ode to Joy')
    const counts: number[] = []
    for (const width of [801, 900, 1024, 1180, 1280, 1440]) {
      const all = LEAST_NEEDED.slice(hasIssues ? 0 : 1)
      await page.setViewportSize({ width, height: 800 })
      await fitted(page)
      const where = `${width} wide, ${hasIssues ? 'four issues' : 'no issues'}`
      const isWhole = await bar.evaluate(
        (row) => row.scrollWidth <= row.clientWidth,
      )
      assert.equal(isWhole, true, where)
      const words = await topWords(page)
      assert.deepEqual(
        words.toSorted(),
        all.slice(all.length - words.length).toSorted(),
        where,
      )
      counts.push(words.length)
      // The last word to go would not have fitted.
      const lastGone = all.at(-words.length - 1)
      if (words.length < all.length && lastGone) {
        const fits = await bar
          .locator('[data-short]', { hasText: lastGone.trim() })
          .evaluate((one) => {
            const row = one.closest('.bar')
            one.removeAttribute('data-short')
            const isWithin = row && row.scrollWidth <= row.clientWidth
            one.setAttribute('data-short', '')
            return isWithin
          })
        assert.equal(fits, false, where)
      }
      // Every control has its name, seen or not.
      for (const name of [
        ...['Fingering', 'Piano', 'Commands', 'Help', 'Options'],
      ]) {
        await bar.getByRole('button', { name, exact: true }).waitFor()
      }
    }
    assert.deepEqual(
      counts,
      counts.toSorted((a, b) => a - b),
    )
    assert.equal(counts.at(-1), hasIssues ? 9 : 8)
  }
  assert.deepEqual(errors, [])
})

test('the top bar has its buttons in one place whatever the title, and one that opened something looks pressed', async () => {
  const { page, errors } = await openApp()
  await page.setViewportSize({ width: 1440, height: 900 })
  const places: number[][] = []
  for (const title of ['A', 'A title too long for the room that a title has']) {
    await newRecorderScore(page, title)
    places.push(
      await page
        .locator('.bar.top :is(button, input):visible')
        .evaluateAll((all) =>
          all.map((one) => one.getBoundingClientRect().left),
        ),
    )
    await page.getByRole('link', { name: 'Back to the library' }).click()
  }
  assert.equal(places[0]?.length, 10)
  assert.deepEqual(places[0], places[1])

  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  await openFrom(page, 'Commands')
  await page.locator('.palette').waitFor()
  // Pressed again, it closes what it opened.
  await page.getByRole('button', { name: 'Commands', exact: true }).click()
  await page.locator('.palette').waitFor({ state: 'detached' })
  assert.deepEqual(errors, [])
})

test('on a computer Notes has about thirty buttons in sight, and “More” holds seven, which it closes on', async () => {
  const { page, errors } = await openApp()
  await page.setViewportSize({ width: 1440, height: 900 })
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  await page.keyboard.press('n')
  const inSight = await page.locator('.bar :is(button, a):visible').count()
  assert.ok(inSight <= 32, String(inSight))
  await openFrom(page, 'More')
  const more = page.getByRole('dialog', { name: 'More' })
  assert.deepEqual(
    await more.locator('.tile > :last-child').allTextContents(),
    ['64th', '32nd', 'Triplet', 'Voice 1', 'Voice 2', 'Play in'],
  )
  await more.getByRole('option', { name: '32nd' }).click()
  await more.waitFor({ state: 'hidden' })
  await page.keyboard.press('g')
  const [first] = firstVoice(await savedScore(page, 'Ode to Joy'), 0) ?? []
  assert.equal(first?.duration.base, '32nd')
  assert.deepEqual(errors, [])
})

test('a click on the music opens the bar that does to it what keys do, over the page and not in its way, and the next key puts it away', async () => {
  const { page, errors } = await openApp()
  await page.setViewportSize({ width: 1440, height: 900 })
  await openSample(page, 'Ode to Joy')
  const under = page.getByRole('toolbar', { name: 'Notes' })
  const { melody } = await firstLine(page)
  const [first, second] = melody
  assert.ok(first && second)
  // While viewing, there is nothing to do to what is clicked.
  await page.mouse.click(first.x, first.y)
  assert.equal(await under.count(), 0)
  await page.keyboard.press('e')
  const height = () =>
    page.locator('.work').evaluate((work) => work.clientHeight)
  const before = await height()
  assert.equal(await under.count(), 0)

  await page.mouse.click(first.x, first.y)
  await under.waitFor()
  assert.equal(await height(), before)
  // A key held down with the mouse is part of the click.
  await page.keyboard.down('Shift')
  await page.mouse.click(second.x, second.y)
  await page.keyboard.up('Shift')
  assert.equal(await under.isVisible(), true)
  assert.equal(
    await page.locator('.status .mode-detail').textContent(),
    '2 notes',
  )
  await page.keyboard.press('Escape')
  assert.equal(await under.count(), 0)
  assert.deepEqual(errors, [])
})

test('a tool keeps its place in the editing bar in every mode, and one the mode does not offer says where it works', async () => {
  const { page, errors } = await openApp()
  await page.setViewportSize({ width: 1024, height: 800 })
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const places = () =>
    page
      .locator('.bar.edit button')
      .evaluateAll((tools) =>
        tools.map((tool) => tool.getBoundingClientRect().left),
      )
  const inNormal = await places()
  for (const mode of ['Notes', 'Fingers', 'Lyrics', 'Chords', 'Measures']) {
    await page.getByRole('button', { name: mode, exact: true }).click()
    assert.deepEqual(await places(), inNormal, mode)
    // What every mode has is never among what a narrow window cuts off.
    for (const name of ['Undo', 'Measure', 'More']) {
      const tool = page.getByRole('button', { name, exact: true })
      const box = await tool.boundingBox()
      assert.ok(box && box.x + box.width <= 1024, `${name} in ${mode}`)
    }
  }
  // It is not disabled for the browser, which would keep the press from it.
  await page.getByRole('button', { name: 'Dot' }).click({ force: true })
  await page
    .getByText('Not in Measures: “Dot” works in Normal or Notes.')
    .waitFor()
  assert.deepEqual(
    (await savedScore(page, 'Ode to Joy')).parts,
    odeToJoy().parts,
  )
  assert.deepEqual(errors, [])
})

// How far the brightness of the editing bar's ground at its right edge is from
// that further in, from 0 to 255.
async function edgeShade(page: Page): Promise<number> {
  const bar = await page.locator('.bar.edit').boundingBox()
  assert.ok(bar)
  const strip = await page.screenshot({
    clip: { x: bar.width - 200, y: bar.y + 1, width: 200, height: 2 },
  })
  return page.evaluate(async (png) => {
    const image = new Image()
    image.src = `data:image/png;base64,${png}`
    await image.decode()
    const canvas = new OffscreenCanvas(image.width, image.height)
    const context = canvas.getContext('2d')
    if (!context) throw new Error('No canvas')
    context.drawImage(image, 0, 0)
    const bright = (x: number) => context.getImageData(x, 0, 1, 1).data[1] ?? 0
    return Math.abs(bright(image.width - 2) - bright(0))
  }, strip.toString('base64'))
}

test('an edge with more tools past it is shaded in a light theme and a dark one, until the end is reached', async () => {
  const { page, errors } = await openApp()
  await page.setViewportSize({ width: 800, height: 800 })
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    const bar = page.locator('.bar.edit')
    await bar.evaluate((el) => el.scrollTo(0, 0))
    assert.ok((await edgeShade(page)) > 60, colorScheme)
    await bar.evaluate((el) => el.scrollTo(el.scrollWidth, 0))
    assert.ok((await edgeShade(page)) < 5, colorScheme)
  }
  assert.deepEqual(errors, [])
})

test('space plays after a bar button was clicked, instead of pressing it again', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  await page.keyboard.press('ArrowUp')
  await page.getByRole('button', { name: 'Undo' }).click()
  await page.keyboard.press('Space')
  await page.getByRole('button', { name: 'Pause' }).waitFor()
  assert.deepEqual(errors, [])
})

test('Enter says so where no issue is left, and in Notes the bar a click brings moves a note an octave', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  for (const key of ['e', 'Enter']) await page.keyboard.press(key)
  await page.getByText('No issues.').waitFor()
  await page.keyboard.press('n')
  const under = page.getByRole('toolbar', { name: 'Notes' })
  await page.locator('.systems .vf-notehead').first().click({ force: true })
  await under.getByRole('button', { name: 'Up an octave' }).click()
  assert.equal((await melodyIn(page, 0))[0], 'E5')
  assert.deepEqual(errors, [])
})

test('the status line says that the score is playing, and Escape stops it and goes no further', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  for (const key of ['e', 'm', 'Space']) await page.keyboard.press(key)
  await page.getByRole('button', { name: 'Pause' }).waitFor()
  const said = page.getByText('Playing. Space pauses, Esc stops.')
  await said.waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Play', exact: true }).waitFor()
  assert.equal(await said.count(), 0)
  assert.equal(await page.locator('.status .mode').textContent(), 'Measures')
  assert.deepEqual(errors, [])
})

declare global {
  interface Window {
    // How many frames the page asks for while the browser shows so many,
    // where a test counts them.
    framesAskedIn?: (frames: number) => Promise<number>
  }
}

test('an open score asks for no frames until it plays, and then follows the sound', async () => {
  // Counts the frames the page asks the browser for, but for those the
  // test itself waits for.
  const { page, errors } = await openApp(() => {
    const ask = window.requestAnimationFrame.bind(window)
    let asked = 0
    window.requestAnimationFrame = (callback) => {
      asked += 1
      return ask(callback)
    }
    window.framesAskedIn = async (frames) => {
      const before = asked
      for (let shown = 0; shown < frames; shown += 1) await new Promise(ask)
      return asked - before
    }
  })
  // How many frames the page asks for while the browser shows thirty.
  const framesAsked = () => page.evaluate(() => window.framesAskedIn?.(30))
  await openSample(page, 'Ode to Joy')
  // What opening the score asked for is over.
  await laidOut(page)
  assert.equal(await framesAsked(), 0)
  await page.keyboard.press('Space')
  await page.locator('.playhead').waitFor()
  assert.ok(((await framesAsked()) ?? 0) > 5)
  await page.keyboard.press('Space')
  await page.getByRole('button', { name: 'Play', exact: true }).waitFor()
  await page.locator('.playhead').waitFor({ state: 'hidden' })
  // The bar is fitted again in the frame after its Play button is back.
  await page.evaluate(() => window.framesAskedIn?.(2))
  assert.equal(await framesAsked(), 0)
  assert.deepEqual(errors, [])
})

test('the command list while viewing finds an editing command and says what it needs', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('Control+k')
  await page
    .getByRole('combobox', { name: 'Search commands' })
    .fill('transpose up a tone')
  const option = page.getByRole('option', { name: /Transpose up a tone/ })
  assert.equal(await option.locator('small').textContent(), 'while editing')
  await page.keyboard.press('Enter')
  const notice = page.getByText('Viewing. E to edit.')
  await notice.waitFor()
  await page.keyboard.press('Escape')
  await notice.waitFor({ state: 'detached' })
  const score = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(score.measures[0]?.key, { fifths: 0, mode: 'major' })
  assert.deepEqual(errors, [])
})

test('stored settings that are not choices fall back to the defaults, and one that is a choice is kept', async () => {
  const { page, errors } = await openApp()
  await page.evaluate(() =>
    localStorage.setItem(
      'gakufu.settings',
      JSON.stringify({ accent: 'chartreuse', theme: 7, paper: 'cream' }),
    ),
  )
  await page.reload()
  await page.getByRole('heading', { name: 'Gakufu' }).waitFor()
  assert.deepEqual(
    await page.evaluate(() => ({ ...document.documentElement.dataset })),
    {
      look: 'label',
      accent: 'vermilion',
      paper: 'cream',
      pointer: 'mouse',
      keys: '',
    },
  )
  assert.deepEqual(errors, [])
})

test("a score's menu in the library changes its instrument, and takes the change back", async () => {
  const { page, errors } = await openApp()
  const study = page
    .getByRole('listitem')
    .filter({ hasText: 'Study in A minor' })
  await study.getByText('guitar · 8 measures').waitFor()
  await page.getByRole('button', { name: 'More for Study in A minor' }).click()
  await page.getByRole('menuitem', { name: 'Change to piano' }).click()
  await study.getByText('piano · 8 measures').waitFor()
  const changed = await savedScore(page, 'Study in A minor')
  assert.equal(changed.parts[0]?.staves.length, 1)

  // The change is taken back from the row, strings and frets and all.
  await study.getByRole('status').getByText('Now a piano score.').waitFor()
  await study.getByRole('button', { name: 'Undo' }).click()
  await study.getByText('guitar · 8 measures').waitFor()
  const undone = await savedScore(page, 'Study in A minor')
  assert.deepEqual(undone.parts[0], guitarStudy().parts[0])

  // Escape closes the menu and gives the keyboard back to its button.
  const more = page.getByRole('button', { name: 'More for Ode to Joy' })
  await more.click()
  await page.keyboard.press('Escape')
  assert.equal(await page.getByRole('menu').count(), 0)
  assert.equal(
    await more.evaluate((button) => button === document.activeElement),
    true,
  )

  assert.deepEqual(errors, [])
})

test('a score deleted from its menu can be put back where it was, a double click on Delete included', async () => {
  const { page, errors } = await openApp()
  // Enough rows for the menu to lie over others, which a second click falls on.
  for (const title of ['One', 'Two', 'Three', 'Four', 'Five']) {
    await newRecorderScore(page, title)
    await page.getByRole('link', { name: 'Back to the library' }).click()
  }
  const rows = page.locator('.library li')
  await page.getByRole('link', { name: /^Five/ }).waitFor()
  const before = await savedScore(page, 'Five')
  await page.getByRole('button', { name: 'More for Five' }).click()
  await page.getByRole('menuitem', { name: 'Delete' }).dblclick()
  await rows.first().getByText('Deleted “Five”.').waitFor()
  await assert.rejects(savedScore(page, 'Five'))
  assert.equal(await rows.count(), 8)
  await rows.first().getByRole('button', { name: 'Undo' }).click()
  await rows.first().getByRole('link', { name: /^Five/ }).waitFor()
  assert.deepEqual(await savedScore(page, 'Five'), before)
  assert.deepEqual(errors, [])
})

test('the original pages open with a score while it has issues, and stay hidden once hidden or once there are none', async () => {
  const { page, errors } = await openApp()
  await page
    .locator('input[type=file]')
    .setInputFiles([minuetPages, minuetScore])
  await assertPageShown(page)
  const pages = page.getByRole('complementary', { name: 'Original pages' })
  const toggle = async () => {
    await page.keyboard.press('Control+k')
    await page.keyboard.type('original pages show')
    await page.keyboard.press('Enter')
  }
  const reopen = async () => {
    await page.reload()
    await page.locator('.systems svg').first().waitFor()
  }
  await reopen()
  assert.equal(await pages.count(), 1)

  await toggle()
  await pages.waitFor({ state: 'detached' })
  await reopen()
  assert.equal(await pages.count(), 0)
  await toggle()
  await pages.waitFor()
  await reopen()
  assert.equal(await pages.count(), 1)

  // Each issue is passed as right, until none is left.
  const left = page.getByRole('button', { name: /issues?$/ })
  await page.keyboard.press('e')
  await page.keyboard.press('F8')
  while ((await left.count()) > 0) {
    const before = await left.innerText()
    await page.keyboard.press('Enter')
    await page.waitForFunction(
      (words) =>
        ![...document.querySelectorAll('button')].some(
          (button) => button.innerText === words,
        ),
      before,
    )
  }
  await savedScore(page, 'Minuet in A minor')
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('link', { name: /^Minuet/ }).click()
  await page.locator('.systems svg').first().waitFor()
  assert.equal(await pages.count(), 0)
  await reopen()
  assert.equal(await pages.count(), 0)
  assert.deepEqual(errors, [])
})

test('a deleted score can be put back after a reload for two days, and is then gone with its pages', async () => {
  const { page, errors } = await openApp()
  await page
    .locator('input[type=file]')
    .setInputFiles([minuetPages, minuetScore])
  await assertPageShown(page)
  const title = await page.locator('.score-name h1').innerText()
  const address = page.url()
  await page.getByRole('link', { name: 'Back to the library' }).click()
  const remove = async () => {
    await page.getByRole('button', { name: `More for ${title}` }).click()
    await page.getByRole('menuitem', { name: 'Delete' }).click()
    await page.getByText(`Deleted “${title}”.`).waitFor()
  }
  const listed = page.getByRole('link', { name: new RegExp(`^${title}`) })
  const deleted = page.getByRole('region', { name: 'Deleted' })

  await remove()
  await page.reload()
  await deleted.getByText(`Deleted “${title}”.`).waitFor()
  assert.equal(await listed.count(), 0)
  await page.getByRole('searchbox').fill(title)
  await page.getByText('Nothing matches.').waitFor()
  // Its address opens nothing, and leads back here.
  await page.goto(address)
  await deleted.waitFor()
  await deleted.getByRole('button', { name: 'Undo' }).click()
  await listed.click()
  await assertPageShown(page)

  await page.getByRole('link', { name: 'Back to the library' }).click()
  await remove()
  const visitAfter = async (hours: number) => {
    await page.clock.setFixedTime(Date.now() + hours * 60 * 60 * 1000)
    await page.reload()
    await page.getByRole('link', { name: /^Ode to Joy/ }).waitFor()
  }
  await visitAfter(47)
  await deleted.waitFor()
  await visitAfter(49)
  assert.equal(await deleted.count(), 0)
  assert.deepEqual(
    await page.evaluate(
      () =>
        new Promise((resolve) => {
          const request = indexedDB.open('gakufu')
          request.onsuccess = () => {
            const kept = request.result
              .transaction('sources')
              .objectStore('sources')
              .getAllKeys()
            kept.onsuccess = () => resolve(kept.result)
          }
        }),
    ),
    [],
  )
  assert.deepEqual(errors, [])
})

// Fills the browser's storage, so that no score is stored in it any longer,
// and leaves a copy of a deleted score there, as a tab that still had it
// open does, with where its page stood.
function leaveInFullStorage(page: Page, id: string): Promise<void> {
  return page.evaluate(
    (wanted) =>
      new Promise<void>((resolve) => {
        const { put } = IDBObjectStore.prototype
        const { commit } = IDBTransaction.prototype
        const refused = new Set<IDBTransaction>()
        IDBObjectStore.prototype.put = function (value, key) {
          if (this.name === 'scores') refused.add(this.transaction)
          return put.call(this, value, key)
        }
        IDBTransaction.prototype.commit = function () {
          if (refused.has(this)) this.abort()
          else commit.call(this)
        }
        const request = indexedDB.open('gakufu')
        request.onsuccess = () => {
          const read = request.result
            .transaction('scores')
            .objectStore('scores')
            .get(wanted)
          read.onsuccess = () => {
            const { deleted: _, ...copy } = read.result
            localStorage.setItem(
              `gakufu.leaving.${wanted}`,
              JSON.stringify({ ...copy, updated: Date.now() }),
            )
            sessionStorage.setItem(
              'gakufu.places',
              JSON.stringify({ [wanted]: 3 }),
            )
            request.result.close()
            resolve()
          }
        }
      }),
    id,
  )
}

test('a score is deleted for good once that is confirmed in its row, a double click on it does nothing more than ask, and nothing of the score is left in the browser', async () => {
  const { page, errors } = await openApp()
  await page
    .locator('input[type=file]')
    .setInputFiles([minuetPages, minuetScore])
  await assertPageShown(page)
  const title = await page.locator('.score-name h1').innerText()
  const id = decodeURIComponent(page.url().split('/').at(-1) ?? '')
  await page.keyboard.press('Control+k')
  await page.keyboard.type('original pages show')
  await page.keyboard.press('Enter')
  await page
    .getByRole('complementary', { name: 'Original pages' })
    .waitFor({ state: 'detached' })
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('button', { name: 'New list' }).click()
  await page.getByLabel('Name of a new list').fill('Evening')
  await page.getByRole('button', { name: 'Make', exact: true }).click()
  await page.getByRole('button', { name: `Add ${title}` }).click()
  await page.getByRole('button', { name: 'Add Ode to Joy' }).click()
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('button', { name: `More for ${title}` }).click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await page.getByText(`Deleted “${title}”.`).waitFor()
  await page.reload()

  const deleted = page.getByRole('region', { name: 'Deleted' })
  const forGood = deleted.getByRole('button', { name: 'Delete for good' })
  const sure = deleted.getByRole('button', { name: 'Yes, delete' })
  await forGood.dblclick()
  await sure.waitFor()
  await forGood.click()
  await sure.waitFor({ state: 'detached' })
  await leaveInFullStorage(page, id)
  assert.deepEqual(await keptOf(page, id), [
    'besides',
    `gakufu.leaving.${id}`,
    'gakufu.opened',
    'gakufu.pagesHidden',
    'gakufu.places',
    'listed',
    'lists',
    'reports',
    'scores',
    'sources',
  ])

  await forGood.click()
  await sure.click()
  await deleted.waitFor({ state: 'detached' })
  assert.deepEqual(await keptOf(page, id), [])
  await page.reload()
  await page
    .getByRole('link', { name: /^Evening/ })
    .getByText('1 score')
    .waitFor()
  assert.equal(await page.getByText(title).count(), 0)
  assert.deepEqual(errors, [])
})

const SAMPLES = ['Jingle Bells', 'Ode to Joy', 'Study in A minor']

// Deletes scores from their menus in the library.
async function deleteScores(page: Page, titles: string[]): Promise<void> {
  for (const title of titles) {
    await page.getByRole('button', { name: `More for ${title}` }).click()
    await page.getByRole('menuitem', { name: 'Delete' }).click()
    await page.getByText(`Deleted “${title}”.`).waitFor()
  }
}

test('one deleted score at a time asks whether it is to go for good, and no second press in one place meets an answer, however wide the window', async () => {
  for (const width of [1280, 390]) {
    const { page, errors } = await openApp()
    await page.setViewportSize({ width, height: 900 })
    await deleteScores(page, SAMPLES)
    await page.reload()
    const rows = page.getByText(/^Deleted “/)
    const ask = page.getByRole('button', { name: 'Delete for good' })
    const answers = page.getByRole('button', { name: /^Yes, delete/ })

    // Each row asked after one over it, then after one under it. The button
    // stays under the finger, and what the second press meets is that button.
    for (const [first, second] of [
      [0, 1],
      [1, 0],
      [2, 3],
    ] as const) {
      await ask.nth(first).click()
      await answers.waitFor()
      const { x, y } = (await ask.nth(second).boundingBox()) ?? { x: 0, y: 0 }
      await page.mouse.click(x + 20, y + 10)
      assert.equal(await answers.count(), 1)
      assert.equal(await ask.nth(second).getAttribute('aria-expanded'), 'true')
      await page.mouse.click(x + 20, y + 10)
      await answers.waitFor({ state: 'detached' })
      assert.equal(await rows.count(), 3)
    }

    // A press elsewhere, which may move the rows, takes the question away.
    await ask.first().click()
    await answers.waitFor()
    await page.getByRole('heading', { name: 'Deleted' }).click()
    await answers.waitFor({ state: 'detached' })

    // The rows move up under a second press on the answer itself.
    await ask.nth(1).click()
    await ask.first().click()
    const { x, y } = (await answers.boundingBox()) ?? { x: 0, y: 0 }
    await page.mouse.click(x + 20, y + 10)
    await page.waitForFunction(
      () => document.querySelectorAll('.deleted .rows > li').length === 3,
    )
    await page.mouse.click(x + 20, y + 10)
    assert.equal(await answers.count(), 0)
    assert.equal(await rows.count(), 2)
    assert.deepEqual(errors, [])
  }
})

test('one row counts and deletes all the deleted scores on the screen, those deleted just now with those from before', async () => {
  const { page, errors } = await openApp()
  const all = page.getByRole('listitem').filter({ hasText: /^All \d deleted/ })
  await deleteScores(page, SAMPLES.slice(0, 2))
  await all.getByText('All 2 deleted').waitFor()
  await page.reload()
  await all.getByText('All 2 deleted').waitFor()
  await deleteScores(page, SAMPLES.slice(2))
  await all.getByText('All 3 deleted').waitFor()

  // One that the search leaves out is neither counted nor taken.
  await page.getByRole('searchbox').fill('Joy')
  await all.getByText('All 2 deleted').waitFor()
  await all.getByRole('button', { name: 'Delete for good' }).click()
  await all.getByRole('button', { name: 'Yes, delete all' }).click()
  await all.waitFor({ state: 'detached' })
  await page.getByRole('searchbox').fill('')
  await page.getByText('Deleted “Study in A minor”.').waitFor()
  assert.equal(await page.getByText(/^Deleted “/).count(), 1)
  assert.deepEqual(errors, [])
})

test('after “Yes, delete” by keyboard the next deleted score’s button has the focus, then the one’s before, and the list where none is left', async () => {
  const { page, errors } = await openApp()
  await deleteScores(page, SAMPLES)
  await page.reload()
  const row = (title: string) =>
    page.getByRole('listitem').filter({ hasText: `Deleted “${title}”.` })
  const rows = page.getByRole('listitem').filter({ hasText: /^Deleted “/ })
  await rows.nth(2).waitFor()
  const [first = '', second = '', third = ''] = (
    await rows.allInnerTexts()
  ).map((text) => text.match(/“(.*)”/)?.[1] ?? '')
  const forGood = async (title: string) => {
    await page.keyboard.press('Enter')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await row(title).waitFor({ state: 'detached' })
  }
  const isFocused = (title: string) =>
    row(title)
      .getByRole('button', { name: 'Delete for good' })
      .evaluate((button) => button === document.activeElement)

  await row(second).getByRole('button', { name: 'Delete for good' }).focus()
  await forGood(second)
  assert.equal(await isFocused(third), true)
  await forGood(third)
  assert.equal(await isFocused(first), true)
  await forGood(first)
  assert.equal(
    await page
      .locator('main > .rows')
      .evaluate((list) => list === document.activeElement),
    true,
  )
  assert.deepEqual(errors, [])
})

test('all the deleted scores are deleted for good at once, but for one that another tab has put back', async () => {
  const { page, errors } = await openApp()
  await deleteScores(page, SAMPLES)
  await page.reload()
  const all = page.getByRole('listitem').filter({ hasText: 'All 3 deleted' })
  await all.waitFor()

  const other = await page.context().newPage()
  await other.goto(page.url())
  await other
    .getByRole('listitem')
    .filter({ hasText: 'Ode to Joy' })
    .getByRole('button', { name: 'Undo' })
    .click()
  await other.getByRole('link', { name: /^Ode to Joy/ }).waitFor()

  await all.getByRole('button', { name: 'Delete for good' }).click()
  await all.getByRole('button', { name: 'Yes, delete all' }).click()
  await page.getByText('“Ode to Joy” was put back meanwhile.').waitFor()
  await page.getByRole('link', { name: /^Ode to Joy/ }).waitFor()
  assert.equal(await page.getByRole('region', { name: 'Deleted' }).count(), 0)
  assert.deepEqual(errors, [])
})

test('what another tab saves of a deleted score is kept, whether or not it is put back', async () => {
  const { page, errors } = await openApp()
  await newRecorderScore(page, 'Shared')
  const other = await page.context().newPage()
  await other.goto(new URL('./', page.url()).href)
  await other.getByRole('button', { name: 'More for Shared' }).click()
  await other.getByRole('menuitem', { name: 'Delete' }).click()
  await other.getByText('Deleted “Shared”.').waitFor()
  await page.keyboard.press('n')
  await page.keyboard.press('g')
  const saved = await savedScore(page, 'Shared')
  assert.equal(firstVoice(saved, 0)?.[0]?.notes[0]?.step, 'G')
  await other.getByRole('button', { name: 'Undo' }).click()
  await other.getByRole('link', { name: /^Shared/ }).waitFor()
  assert.deepEqual(await savedScore(page, 'Shared'), saved)
  assert.deepEqual(errors, [])
})

// Takes a score out of the browser's storage for good, as if the library
// had never had it.
function forget(page: Page, id: string): Promise<void> {
  return page.evaluate(
    (wanted) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('gakufu')
        request.onsuccess = () => {
          const stores = ['scores', 'listed']
          const transaction = request.result.transaction(stores, 'readwrite')
          for (const name of stores) {
            transaction.objectStore(name).delete(wanted)
          }
          transaction.oncomplete = () => resolve()
          transaction.onabort = () => reject(transaction.error)
        }
      }),
    id,
  )
}

test('“New score” has each sample score the library lacks, and leaves the scores that are there as they are', async () => {
  const { page, errors } = await openApp()
  const samples = page
    .getByRole('dialog', { name: 'New score' })
    .getByRole('group', { name: 'Sample scores' })
  const rows = page.locator('.library li')
  await page.getByRole('button', { name: 'New score' }).click()
  await page.getByRole('button', { name: 'Make a score' }).waitFor()
  assert.equal(await samples.count(), 0)
  await page.keyboard.press('Escape')

  // A library from before the recorder's sample, whose user has changed
  // the piano's.
  await openSample(page, 'Ode to Joy')
  for (const key of ['e', 'ArrowUp']) await page.keyboard.press(key)
  const changed = await savedScore(page, 'Ode to Joy')
  await forget(page, 'sample-jingle-bells')
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('link', { name: /^Ode to Joy/ }).waitFor()
  assert.equal(await rows.count(), 2)
  await page.getByRole('button', { name: 'New score' }).click()
  assert.deepEqual(await samples.getByRole('button').allTextContents(), [
    'Jingle Bells',
  ])
  await samples.getByRole('button', { name: 'Jingle Bells' }).click()
  await page.getByRole('heading', { name: 'Jingle Bells' }).first().waitFor()
  assert.equal((await savedScore(page, 'Jingle Bells')).measures.length, 16)
  assert.deepEqual(await savedScore(page, 'Ode to Joy'), changed)

  // One that was deleted is put back.
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('button', { name: 'More for Jingle Bells' }).click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await page.getByText('Deleted “Jingle Bells”.').waitFor()
  await page.getByRole('button', { name: 'New score' }).click()
  await samples.getByRole('button', { name: 'Jingle Bells' }).click()
  await page.getByRole('heading', { name: 'Jingle Bells' }).first().waitFor()
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('link', { name: /^Jingle Bells/ }).waitFor()
  assert.equal(await rows.count(), 3)
  await page.getByRole('button', { name: 'New score' }).click()
  await page.getByRole('button', { name: 'Make a score' }).waitFor()
  assert.equal(await samples.count(), 0)
  assert.deepEqual(errors, [])
})

test('a library that was emptied stays empty, and says how to start', async () => {
  const { page, errors } = await openApp()
  await page.getByRole('searchbox').fill('no such score')
  await page.getByText('Nothing matches.').waitFor()
  await page.getByRole('searchbox').fill('')
  for (const title of ['Study in A minor', 'Jingle Bells', 'Ode to Joy']) {
    await page.getByRole('button', { name: `More for ${title}` }).click()
    await page.getByRole('menuitem', { name: 'Delete' }).click()
    await page.getByText(`Deleted “${title}”.`).waitFor()
  }
  await page.reload()
  await page.getByText('Nothing here yet.').waitFor()
  assert.equal(await page.locator('.library > ul > li').count(), 0)
  assert.deepEqual(errors, [])
})

// What each browser says of a record whose key is taken.
const KEY_TAKEN = {
  chromium: 'Key already exists in the object store.',
  firefox:
    'A mutation operation in the transaction failed because a constraint was not satisfied.',
  webkit: 'Key already exists in the object store',
}

test('a library the browser refuses to store says the browser’s reason', async () => {
  // Stands in for a browser that refuses a score after taking it, as one
  // with no room left does: the refusal comes later, on the request.
  const { page, errors } = await openApp(() => {
    IDBObjectStore.prototype.put = function refused(value: unknown) {
      this.add(value)
      return this.add(value)
    }
  })
  assert.equal(
    await page.getByText(/^The library could not be opened\./).textContent(),
    `The library could not be opened. ${KEY_TAKEN[engine]}`,
  )
  assert.deepEqual(errors, [])
})

test('the browser is asked to keep the library once it has a score of its own', async () => {
  const context = await newContext()
  // Stands in for a browser that agrees, and counts how often it is asked.
  await context.addInitScript(() => {
    StorageManager.prototype.persist = async () => {
      const asked = Number(localStorage.getItem('asked') ?? 0) + 1
      localStorage.setItem('asked', String(asked))
      return true
    }
    StorageManager.prototype.persisted = async () =>
      localStorage.getItem('asked') !== null
  })
  const page = await context.newPage()
  const asked = () => page.evaluate(() => localStorage.getItem('asked'))
  await page.goto(address)
  const warning = page.getByText(/^Only in this browser/)
  await warning.waitFor()
  assert.equal(await asked(), null)

  await newRecorderScore(page, 'Mine')
  await page.keyboard.press('n')
  await page.keyboard.press('g')
  await savedScore(page, 'Mine')
  assert.equal(await asked(), '1')
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('link', { name: /^Mine/ }).waitFor()
  await warning.waitFor({ state: 'detached' })
})

test("a score's menu is for the score as another tab left it", async () => {
  const { page, errors } = await openApp()
  const other = await page.context().newPage()
  await other.goto(page.url())
  await other.getByRole('button', { name: 'More for Study in A minor' }).click()
  await other.getByRole('menuitem', { name: 'Change to piano' }).click()
  await other.getByText('piano · 8 measures').waitFor()

  await page.getByText('guitar · 8 measures').waitFor()
  await page.getByRole('button', { name: 'More for Study in A minor' }).click()
  await page.getByRole('menuitem', { name: 'Change to guitar' }).waitFor()
  await page.getByText('piano · 8 measures').waitFor()
  assert.deepEqual(errors, [])
})

// A browser whose storage fails to read a score from `failReads()` on.
function storageThatFails(): void {
  const transaction = IDBDatabase.prototype.transaction
  let isFailing = false
  IDBDatabase.prototype.transaction = function (names, ...rest) {
    if (isFailing && names === 'scores') {
      throw new DOMException('No store', 'UnknownError')
    }
    return transaction.call(this, names, ...rest)
  }
  Object.assign(window, {
    failReads: () => {
      isFailing = true
    },
  })
}

test('an export from a menu whose score could not be read says so, and hands over no older copy', async () => {
  const { page, errors } = await openApp(storageThatFails)
  const row = page.getByRole('listitem').filter({ hasText: 'Study in A minor' })
  await page.getByRole('button', { name: 'More for Study in A minor' }).click()
  await page.getByRole('menuitem', { name: 'Change to piano' }).click()
  await page.getByText('piano · 8 measures').waitFor()
  await page.evaluate(() => {
    const { failReads } = window as { failReads?: () => void }
    failReads?.()
  })
  const downloads: Download[] = []
  page.on('download', (download) => downloads.push(download))
  await page.getByRole('button', { name: 'More for Study in A minor' }).click()
  await page.getByRole('menuitem', { name: 'Export MusicXML' }).click()
  assert.equal(
    await row.getByRole('alert').innerText(),
    'It couldn’t be read from storage. Reload the page.',
  )
  assert.equal(downloads.length, 0)
  assert.deepEqual(errors, [])
})

test('a score another tab deleted goes to the deleted ones when its menu is opened', async () => {
  const { page, errors } = await openApp()
  const other = await page.context().newPage()
  await other.goto(page.url())
  await other.getByRole('button', { name: 'More for Ode to Joy' }).click()
  await other.getByRole('menuitem', { name: 'Delete' }).click()
  await other.getByText('Deleted “Ode to Joy”.').waitFor()

  await page.getByRole('button', { name: 'More for Ode to Joy' }).click()
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor({
    state: 'detached',
  })
  const deleted = page.getByRole('region', { name: 'Deleted' })
  await deleted.getByText('Deleted “Ode to Joy”.').waitFor()
  assert.equal(await page.getByRole('link', { name: /Study/ }).count(), 1)
  assert.deepEqual(errors, [])
})

test('scores stored before the library kept a list of them are listed, and the deleted one among the deleted', async () => {
  const context = await newContext()
  const page = await context.newPage()
  // A page at the app's address that does not start the app.
  await page.goto(new URL('icon.svg', address).href)
  await page.evaluate(
    (score) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('gakufu', 2)
        request.onupgradeneeded = () => {
          for (const name of ['scores', 'sources', 'checked']) {
            request.result.createObjectStore(name, { keyPath: 'id' })
          }
        }
        request.onsuccess = () => {
          const database = request.result
          const writing = database.transaction('scores', 'readwrite')
          const { id, title } = score
          const scores = writing.objectStore('scores')
          scores.put({ id, title, updated: 0, score })
          scores.put({
            id: 'gone',
            title: 'Gone',
            updated: 0,
            score: { ...score, id: 'gone', title: 'Gone' },
            deleted: Date.now(),
          })
          writing.oncomplete = () => {
            database.close()
            resolve()
          }
          writing.onerror = () => reject(writing.error)
        }
        request.onerror = () => reject(request.error)
      }),
    guitarStudy(),
  )
  await page.goto(address)
  const study = page
    .getByRole('listitem')
    .filter({ hasText: 'Study in A minor' })
  await study.getByText('guitar · 8 measures').waitFor()
  // The library was not empty, so it was given no samples, and the score
  // that was deleted then is among the deleted ones, to be put back.
  assert.equal(await page.getByRole('link', { name: /measures/ }).count(), 1)
  const deleted = page.getByRole('region', { name: 'Deleted' })
  await deleted.getByText('Deleted “Gone”.').waitFor()
  await deleted.getByRole('button', { name: 'Undo' }).click()
  await page.getByRole('link', { name: /^Gone/ }).waitFor()
  await study.getByRole('link').click()
  await page.locator('.systems .vf-notehead').first().waitFor()
})

test('a whole measure selected with M is fingered note by note for guitar and recorder', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('p')
  await showAlso(page, 'guitar', 'piano', 'recorder')
  await page.keyboard.press('m')
  await page
    .getByRole('region', { name: 'Guitar' })
    .getByRole('button', { name: 'Tablature' })
    .click()
  await page
    .getByRole('img', {
      name: 'Tablature: string 1 fret 0, string 1 fret 0, string 1 fret 1, string 1 fret 3',
    })
    .waitFor()
  const recorder = page.getByRole('region', { name: 'Recorder' })
  await recorder.getByText('G5', { exact: true }).waitFor()
  const played = recorder.locator('.drawing strong')
  assert.deepEqual(await played.allTextContents(), ['E5', 'E5', 'F5', 'G5'])
  assert.equal(await recorder.getByText('too low').count(), 0)
  assert.deepEqual(errors, [])
})

test('M twice selects the measure on both staves, the fingering panel then shows both hands, and {, Shift+Home, and Shift+End select on to other measures', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  for (const key of ['e', 'p', ']', 'm']) await page.keyboard.press(key)
  const status = page.locator('.status')
  assert.equal(await status.locator('.mode').textContent(), 'Measures')
  assert.equal(await status.locator('.mode-detail').textContent(), '2 of 16')
  const handsAre = (...names: string[]) =>
    page.waitForFunction(
      (expected) =>
        [...document.querySelectorAll('.hand h2')]
          .map((heading) => heading.textContent)
          .join() === expected,
      names.join(),
    )
  await handsAre('Right hand')
  assert.equal(await page.locator('.overlay .measure').count(), 1)

  await page.keyboard.press('m')
  assert.equal(
    await status.locator('.mode-detail').textContent(),
    '2 of 16 · both staves',
  )
  await handsAre('Left hand', 'Right hand')
  // The left hand's B, D, and G.
  assert.equal(
    await page
      .getByRole('region', { name: 'Left hand' })
      .locator('.mark.now')
      .count(),
    3,
  )
  assert.equal(await page.locator('.overlay .measure').count(), 2)
  // No note is marked by itself: the measures are the selection.
  assert.equal(await page.locator('.overlay .selected').count(), 0)

  await page.keyboard.press('m')
  await handsAre('Right hand')

  for (const [key, detail] of [
    ['Shift+End', 'measures 2 to 16 of 16'],
    ['{', 'measures 2 to 15 of 16'],
    ['Shift+Home', 'measures 1 to 2 of 16'],
  ] as const) {
    await page.keyboard.press(key)
    assert.equal(await status.locator('.mode-detail').textContent(), detail)
  }
  assert.deepEqual(errors, [])
})

test('a double click on a note selects its whole measure', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const note = page.locator('.systems .vf-notehead').nth(2)
  await page.keyboard.press('p')
  // The selection's overlay lies over the notes, so the click is made at
  // the note's place whatever is on top.
  await note.dblclick({ force: true })
  await page
    .getByRole('region', { name: 'Right hand' })
    .getByText('E E F G', { exact: true })
    .waitFor()
  assert.deepEqual(errors, [])
})
