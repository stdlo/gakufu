// Rules of printed music, each checked on a small score by reading what
// was drawn. What is expected is written out from the rule.

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { afterEach, test } from 'node:test'
import {
  eventAt,
  importGuitarText,
  layVerses,
  newScore,
  odeToJoy,
  readVerses,
  scoreFromFile,
  scoreToFile,
  setChordSymbol,
  setClef,
  setDynamic,
  setFinger,
  setGraceNotes,
  setOrnament,
  setArpeggio,
  setBreak,
  setBend,
  setGlissando,
  setLegato,
  setSlideIn,
  setSlideOut,
  setTremolo,
  setTremoloToNext,
  setKey,
  setLineBreaks,
  setLyric,
  setNoteFlag,
  setPluck,
  setStaffCount,
  setTime,
  sungPlaces,
  toggleArticulation,
  toggleFermata,
  setMeasureMeta,
  setWords,
  setPickup,
  shiftSteps,
  toggleHairpin,
  toggleLineStart,
  toggleOctaveLine,
  togglePedal,
  type Alter,
  type DurationBase,
  type Event,
  type Legato,
  type EventRef,
  type Finger,
  type Instrument,
  type MeasureMeta,
  type OctaveLineKind,
  type Part,
  type PluckingFinger,
  type Score,
  type Slash,
  type Step,
} from '@gakufu/core'
import { chordTones } from '@gakufu/theory'
import { engine } from '@gakufu/test-browser'
import type { Page } from 'playwright'
import { address, libraryListed, newContext } from './app.ts'
import { isHead, readMarks, type Box, type Mark } from './drawn.ts'
import { drawings } from './laidOut.ts'

type ScoreSize = 'small' | 'medium' | 'large'

// The app at its library, in a window this wide and tall enough to have
// every system of a score drawn.
async function openAt(width: number, scoreSize: ScoreSize): Promise<Page> {
  const context = await newContext({
    viewport: { width, height: 10_000 },
  })
  const page = await context.newPage()
  await page.addInitScript(
    (settings) => localStorage.setItem('gakufu.settings', settings),
    JSON.stringify({ scoreSize }),
  )
  await page.goto(address)
  return page
}

// Opens a score from the library, and waits until every system is drawn.
async function open(page: Page, score: Score): Promise<void> {
  await page.locator('input[type=file]').setInputFiles({
    name: 'score.gakufu',
    mimeType: 'application/json',
    buffer: Buffer.from(scoreToFile(score)),
  })
  await page.locator('.systems svg').first().waitFor()
  await page
    .locator('.system:not(:has(svg))')
    .first()
    .waitFor({ state: 'detached' })
}

// Opens a score in the app, in a page of its own.
async function openDrawn(
  score: Score,
  width: number,
  scoreSize: ScoreSize = 'medium',
): Promise<Page> {
  const page = await openAt(width, scoreSize)
  await open(page, score)
  return page
}

// The pages a test's scores are drawn in, by width and size: the app is
// started once for each, and a score after the first is opened from its
// library, where the one before was left. A test's pages are closed when it
// ends.
const drawingPages = new Map<string, Page>()
afterEach(() => drawingPages.clear())

// Opens a score and reads the marks of each system.
async function draw(
  score: Score,
  width = 1200,
  scoreSize: ScoreSize = 'medium',
): Promise<Mark[][]> {
  const kind = `${width} ${scoreSize}`
  let page = drawingPages.get(kind)
  if (page) {
    await page.evaluate(() => {
      location.hash = '#/'
    })
    await libraryListed(page)
  } else {
    page = await openAt(width, scoreSize)
    drawingPages.set(kind, page)
  }
  await open(page, score)
  const systems: Mark[][] = []
  for (const svg of await page.locator('.systems svg').all()) {
    systems.push(await svg.evaluate(readMarks))
  }
  return systems
}

const BASES: Record<string, DurationBase> = {
  w: 'whole',
  h: 'half',
  q: 'quarter',
  e: 'eighth',
  s: '16th',
}
const ALTERS: Record<string, Alter> = { b: -1, '': 0, '#': 1 }
const SLASHES: Record<string, Slash> = { beat: 'beat', strum: 'rhythm' }

// 'C#4+E4/q.' is a dotted quarter chord and 'r/h' a half rest. '~' after
// one ties it on, '(' before it starts a slur, and ')' after it ends one.
// 'C4/e3' is an eighth of a triplet. 'beat/q' is a slash on a beat, and
// 'strum/e' one in a rhythm.
function event(token: string): Event {
  const [names = '', length = ''] = token.replaceAll(/[()~]/g, '').split('/')
  const base = BASES[length[0] ?? '']
  if (!base) throw new RangeError(`${token} has no length`)
  const isTied = token.includes('~')
  const slash = SLASHES[names]
  return {
    duration: {
      base,
      dots: length.endsWith('.') ? 1 : 0,
      ...(length.endsWith('3') ? { tuplet: { actual: 3, normal: 2 } } : {}),
    },
    ...(slash && { slash }),
    ...(slash && isTied && { slashTied: true }),
    notes:
      names === 'r' || slash
        ? []
        : names.split('+').map((name) => ({
            step: name[0] as Step,
            alter: ALTERS[name.slice(1, -1)] ?? 0,
            octave: Number(name.at(-1)),
            ...(isTied ? { tieToNext: true } : {}),
          })),
    ...(token.includes('(') ? { slurStart: true } : {}),
    ...(token.includes(')') ? { slurEnd: true } : {}),
  }
}

type Written = {
  instrument?: Instrument
  time?: [beats: number, beatType: number]
  fifths?: number
}

// A score under a plain treble clef, or a piano's two clefs, from each
// staff's measures.
function written(staves: string[][], options: Written = {}): Score {
  const { instrument = 'recorder', time = [4, 4], fifths = 0 } = options
  const score = newScore({
    id: 'test',
    title: 'Test',
    instrument,
    key: { fifths, mode: 'major' },
    time: { beats: time[0], beatType: time[1] },
    measures: staves[0]?.length ?? 1,
  })
  const plain =
    instrument === 'recorder'
      ? setClef(score, { part: 0, staff: 0, measure: 0 }, 'treble')
      : score
  return {
    ...plain,
    parts: plain.parts.map((part) => ({
      ...part,
      staves: part.staves.map((staff, s) => ({
        measures: staff.measures.map((measure, m) => ({
          ...measure,
          voices: (staves[s]?.[m] ?? 'r/w').split(' | ').map((voice) => ({
            events: voice.split(' ').map(event),
          })),
        })),
      })),
    })),
  }
}

function marksIn(marks: Mark[], kind: string): Mark[] {
  return marks.filter((mark) => mark.in.includes(kind))
}

// The y of the lines of each staff of a system, from the top one down.
function staffLines(marks: Mark[]): number[][] {
  const lines = [...new Set(marksIn(marks, 'stave').map(({ y }) => y))]
  const staves: number[][] = []
  for (const y of lines.toSorted((a, b) => a - b)) {
    const staff = staves.at(-1)
    if (staff && y - (staff.at(-1) ?? 0) < 20 && staff.length < 5) staff.push(y)
    else staves.push([y])
  }
  return staves
}

function numberOf(marks: Mark[] | undefined): string | undefined {
  return marks?.find((mark) => mark.in.length === 0 && /^\d+$/.test(mark.text))
    ?.text
}

const HALVES = 'C5/h C5/h'

// The characters of a tempo mark.
const HALF = 'eca3'
const QUARTER = 'eca5'
const DOT = 'ecb7'

test('a pickup is not counted in the measure numbers', async () => {
  const score = written([['C5/q', ...Array.from({ length: 23 }, () => HALVES)]])
  const numbers = (systems: Mark[][]) => systems.map(numberOf)
  assert.deepEqual(numbers(await draw(score, 700)), [undefined, '9', '17'])
  const pickup = setPickup(score, 0, true)
  assert.deepEqual(numbers(await draw(pickup, 700)), [undefined, '8', '16'])
})

// How large the music of an open score is, 1 being the size it is asked for in.
function sizeDrawn(page: Page): Promise<number | undefined> {
  return page
    .locator('.systems .vf-stave path')
    .first()
    .evaluate((path: SVGPathElement) => path.getScreenCTM()?.a)
}

// How large the music is on a page of a width, and the measure number of each
// line.
async function linesDrawn(
  score: Score,
  width: number,
): Promise<(number | string | undefined)[]> {
  const page = await openDrawn(score, width)
  const numbers: (string | undefined)[] = []
  for (const svg of await page.locator('.systems svg').all()) {
    numbers.push(numberOf(await svg.evaluate(readMarks)))
  }
  const size = await sizeDrawn(page)
  await page.context().close()
  return [size, ...numbers]
}

test('lines start where they did in print, drawn smaller on a narrower page down to two thirds of the size, and are broken further at full size on one narrower still', async () => {
  const measures = Array.from({ length: 12 }, () => 'C5/e '.repeat(8).trim())
  const score = toggleLineStart(toggleLineStart(written([measures]), 4), 8)
  assert.deepEqual(await linesDrawn(score, 1200), [1, undefined, '5', '9'])
  assert.deepEqual(await linesDrawn(score, 700), [0.85, undefined, '5', '9'])
  assert.deepEqual(await linesDrawn(score, 400), [
    1,
    undefined,
    '2',
    '4',
    '5',
    '7',
    '9',
    '11',
  ])
  assert.deepEqual(await linesDrawn(setLineBreaks(score, 3), 1200), [
    1,
    undefined,
    '4',
    '7',
    '10',
  ])
  assert.deepEqual(await linesDrawn(setLineBreaks(score, 'fit'), 1200), [
    1,
    undefined,
    '6',
    '11',
  ])
})

// A tune of eighth notes with a line in print every four measures, sharps
// making the last `wide` measures wider, and every line of as many notes.
function wideAtTheEnd(count: number, wide: number): Score {
  const measures = Array.from({ length: count }, (_, index) =>
    `${index < count - wide ? 'C5' : 'C#5'}/e D${index < count - wide ? '' : '#'}5/e `
      .repeat(4)
      .trim(),
  )
  let score = written([measures])
  for (let start = 4; start < count; start += 4) {
    score = toggleLineStart(score, start)
  }
  return score
}

test('a line of print wider than those before it makes the whole score smaller, and is not broken', async () => {
  const score = wideAtTheEnd(24, 8)
  const lines = [undefined, '5', '9', '13', '17', '21']
  assert.deepEqual(await linesDrawn(score, 1200), [1, ...lines])
  assert.deepEqual(await linesDrawn(score, 900), [0.85, ...lines])
  assert.deepEqual(await linesDrawn(score, 800), [0.75, ...lines])
})

test('a line of print far under the screen that is wider than the others makes the score smaller once it is laid out, and the page stays where it is', async () => {
  const context = await newContext({ viewport: { width: 900, height: 600 } })
  const page = await context.newPage()
  await page.goto(address)
  await page.locator('input[type=file]').setInputFiles({
    name: 'score.gakufu',
    mimeType: 'application/json',
    buffer: Buffer.from(scoreToFile(wideAtTheEnd(160, 4))),
  })
  await page.locator('.systems svg').first().waitFor()
  await page.locator('.system >> nth=39').waitFor({ state: 'attached' })
  assert.equal(await page.locator('.system').count(), 40)
  assert.equal(await sizeDrawn(page), 0.85)
  assert.equal(
    await page.evaluate(() => document.querySelector('.sheet')?.scrollTop),
    0,
  )
  await context.close()
})

test('a tempo is counted in the beat and stands over the time signature', async () => {
  const marks = async (time: [number, number], tempo: number) => {
    const score = setMeasureMeta(written([['r/w']], { time }), 0, { tempo })
    const [system = []] = await draw(score)
    const start = system.findIndex(({ text }) => text === '=')
    const dotted = system[start - 1]?.text === DOT
    const mark = system.slice(start - (dotted ? 2 : 1), start + 2)
    const [signature] = marksIn(system, 'timesignature')
    assert.equal(Math.round(mark[0]?.x ?? 0), Math.round(signature?.x ?? 0))
    return mark.map(({ text }) => text)
  }
  assert.deepEqual(await marks([6, 8], 90), [QUARTER, DOT, '=', '60'])
  assert.deepEqual(await marks([2, 2], 180), [HALF, '=', '90'])
  assert.deepEqual(await marks([4, 4], 90), [QUARTER, '=', '90'])
})

const G_CLEF = 'e050'
const G_CLEF_8VA = 'e053'
const F_CLEF = 'e062'
const FLAT = 'e260'
const NATURAL = 'e261'
const SHARP = 'e262'

// The barlines of the first staff of a system, from the left: where each
// starts, and its strokes.
function barlines(marks: Mark[]): { x: number; strokes: string }[] {
  const top = Math.min(...marksIn(marks, 'stave').map(({ y }) => y))
  const strokes = marksIn(marks, 'stavebarline')
    .filter(({ y, width }) => width > 0 && y < top + 1)
    .toSorted((a, b) => a.x - b.x)
  const lines: { x: number; strokes: string }[] = []
  let end = -Infinity
  for (const { x, width } of strokes) {
    const last = lines.at(-1)
    const kind = width > 1 ? 'thick' : 'thin'
    // Two measures draw the line between them at the same place.
    if (x < end) continue
    if (last && x - end < 5) last.strokes += ` ${kind}`
    else lines.push({ x, strokes: kind })
    end = x + width
  }
  return lines
}

test('a new clef is small and stands before the barline', async () => {
  const whole = ['C4/w', 'C4/w', 'C4/w']
  const score = setClef(
    written([whole, whole], { instrument: 'piano' }),
    { part: 0, staff: 1, measure: 1 },
    'treble',
  )
  const [system = []] = await draw(score)
  const [upper, lower, changed, ...others] = marksIn(system, 'clef')
  assert.deepEqual(
    [upper?.text, lower?.text, changed?.text, others.length],
    [G_CLEF, F_CLEF, G_CLEF, 0],
  )
  assert.equal(changed?.size, (lower?.size ?? 0) * (2 / 3))
  const [first] = barlines(system)
  const clefs = [lower?.x ?? 0, changed?.x ?? 0, first?.x ?? 0]
  assert.deepEqual(
    clefs,
    clefs.toSorted((a, b) => a - b),
  )
})

const BLACK_HEAD = 'e0a4'
const HALF_HEAD = 'e0a3'

// The small clefs drawn among the notes of a system, and the noteheads of a
// kind on a staff, from the left.
function clefChanges(marks: Mark[]): Mark[] {
  return marksIn(marks, 'clef-change')
}

function headsOn(marks: Mark[], code: string, staff: number[]): Mark[] {
  const [top = 0, , , , bottom = 0] = staff
  return marksIn(marks, 'notehead')
    .filter(({ text }) => text === code)
    .filter(({ y }) => y > top - 45 && y < bottom + 45)
    .toSorted((a, b) => a.x - b.x)
}

test('a clef that changes inside a measure is small, before its note and that note’s accidental, and the notes after it are read under it', async () => {
  const lower = ['C3/q D3/q F#4/q G4/q', 'C3/w']
  const score = setClef(
    setClef(
      written([['C5/w', 'C5/w'], lower], { instrument: 'piano' }),
      { part: 0, staff: 1, measure: 0 },
      'treble',
      13440,
    ),
    { part: 0, staff: 1, measure: 1 },
    'bass',
  )
  const [system = []] = await draw(score)
  const [, staff = []] = staffLines(system)
  const [top = 0, , , gLine = 0, bottom = 0] = staff
  const [changed, ...others] = clefChanges(system)
  assert.deepEqual(
    [changed?.text, changed?.size, changed?.y, others.length],
    [G_CLEF, 20, gLine - 0.5, 0],
  )
  const [c3, d3, fSharp4, g4] = headsOn(system, BLACK_HEAD, staff)
  // C3 in the second space of the bass clef and D3 on its middle line, then
  // F4 in the first space of the treble clef and G4 on its second line.
  assert.deepEqual(
    [c3?.y, d3?.y, fSharp4?.y, g4?.y].map((y) => (y ?? 0) + 0.5),
    [top + 25, top + 20, bottom - 5, bottom - 10],
  )
  const sharp = marksIn(system, 'notehead').find(({ text }) => text === SHARP)
  const across = [
    d3?.box.right ?? 0,
    changed?.box.left ?? 0,
    changed?.box.right ?? 0,
    sharp?.box.left ?? 0,
    fSharp4?.box.left ?? 0,
  ]
  assert.deepEqual(
    across,
    across.toSorted((a, b) => a - b),
  )
  // The bass clef the next measure is in stands before the barline.
  const small = marksIn(system, 'clef').filter(({ size }) => size === 20)
  const [barline] = barlines(system)
  assert.deepEqual(
    small.map(({ text }) => text),
    [F_CLEF],
  )
  assert.ok((g4?.box.right ?? Infinity) < (small[0]?.box.left ?? 0))
  assert.ok((small[0]?.box.right ?? Infinity) < (barline?.x ?? 0))
})

test('a clef that changes where only the second voice has a note reaches the first voice from there', async () => {
  const lower = ['C4/h C4/h | A3/q A3/q A3/q A3/q']
  const score = setClef(
    written([['C5/w'], lower], { instrument: 'piano' }),
    { part: 0, staff: 1, measure: 0 },
    'treble',
    6720,
  )
  const [system = []] = await draw(score)
  const [, staff = []] = staffLines(system)
  const [top = 0, , , , bottom = 0] = staff
  // Middle C is a ledger line over the bass clef and one under the treble
  // clef. The A below it is the bass clef's top line, and hangs under the
  // second ledger line of the treble clef.
  assert.deepEqual(
    headsOn(system, HALF_HEAD, staff).map(({ y }) => y + 0.5),
    [top - 10, bottom + 10],
  )
  const quarters = headsOn(system, BLACK_HEAD, staff)
  assert.deepEqual(
    quarters.map(({ y }) => y + 0.5),
    [top, bottom + 20, bottom + 20, bottom + 20],
  )
  const [changed, ...others] = clefChanges(system)
  assert.deepEqual([changed?.text, others.length], [G_CLEF, 0])
  assert.ok((quarters[0]?.box.right ?? Infinity) < (changed?.box.left ?? 0))
  // A staff space stands between the clef and its note: 10, by the boxes
  // Chromium draws round the two. A box is as wide as its browser makes it,
  // and Firefox has them 8 apart and WebKit 12, so the room is read from
  // where the clef's letter ends to where the head's starts, which is 12 in
  // all three.
  const room = (quarters[1]?.x ?? 0) - (changed?.textEnd ?? 0)
  assert.ok(room > 11 && room < 13, `${room}`)
})

test('a clef that changed inside the last measure of a line is not drawn again at its end, and the next line starts with it', async () => {
  const whole = Array.from({ length: 6 }, () => 'C4/w')
  const lower = ['C4/w', 'C4/w', 'C4/h C4/h', 'C4/w', 'C4/w', 'C4/w']
  const score = setClef(
    written([whole, lower], { instrument: 'piano' }),
    { part: 0, staff: 1, measure: 2 },
    'treble',
    13440,
  )
  const [first = [], second = []] = await draw(score, 360)
  assert.equal(numberOf(second), '4')
  assert.deepEqual(
    clefChanges(first).map(({ text, size }) => [text, size]),
    [[G_CLEF, 20]],
  )
  assert.deepEqual(
    marksIn(first, 'clef').map(({ text, size }) => [text, size]),
    [
      [G_CLEF, 30],
      [F_CLEF, 30],
    ],
  )
  assert.deepEqual(
    marksIn(second, 'clef').map(({ text, size }) => [text, size]),
    [
      [G_CLEF, 30],
      [G_CLEF, 30],
    ],
  )
})

test('a measure of rests with a clef change among them shows its rests, and the clef before the one it changes at', async () => {
  const score = setClef(
    written([['C5/w'], ['r/h r/h']], { instrument: 'piano' }),
    { part: 0, staff: 1, measure: 0 },
    'treble',
    13440,
  )
  const [system = []] = await draw(score)
  const rests = marksIn(system, 'notehead')
    .filter(({ text }) => text === HALF_REST)
    .toSorted((a, b) => a.x - b.x)
  const [changed] = clefChanges(system)
  assert.equal(rests.length, 2)
  assert.ok((rests[0]?.box.right ?? Infinity) < (changed?.box.left ?? 0))
  assert.ok((changed?.box.right ?? Infinity) < (rests[1]?.box.left ?? 0))
})

test('a line ends with a warning of a new key, time, or clef on the next', async () => {
  const whole = Array.from({ length: 4 }, () => 'C4/w')
  const plain = written([whole, whole], { instrument: 'piano', fifths: 1 })
  const change = (measure: number) => {
    const place = { part: 0, staff: 0, measure }
    const inFlats = setKey(plain, measure, { fifths: -2, mode: 'major' })
    const inThree = setTime(inFlats, measure, { beats: 3, beatType: 4 })
    return setClef(inThree, place, 'bass')
  }
  const [first = [], second = []] = await draw(change(3), 420)
  assert.equal(numberOf(second), '4')
  const lastBarline = barlines(first).at(-1)
  const after = marksIn(first, 'warning').filter(({ text }) => text !== '')
  assert.ok(after.every(({ x }) => x > (lastBarline?.x ?? Infinity)))
  const texts = after.map(({ text }) => text)
  const warning = [NATURAL, FLAT, FLAT, 'e083', 'e084']
  assert.deepEqual(texts, [...warning, ...warning])
  const clef = marksIn(first, 'clef').find(({ text }) => text === F_CLEF)
  assert.ok((clef?.x ?? Infinity) < (lastBarline?.x ?? 0))
  // The naturals are not said again on the new line.
  assert.deepEqual(
    marksIn(second, 'keysignature').map(({ text }) => text),
    [FLAT, FLAT, FLAT, FLAT],
  )
  // A change inside a line needs no warning.
  assert.deepEqual(marksIn((await draw(change(1)))[0] ?? [], 'warning'), [])
})

test('a new key follows a thin double barline, and a new time a single one', async () => {
  const score = written([['C5/w', 'C5/w', 'C5/w']])
  const inD = setKey(score, 1, { fifths: 2, mode: 'major' })
  const [system = []] = await draw(setTime(inD, 2, { beats: 2, beatType: 2 }))
  assert.deepEqual(
    barlines(system).map(({ strokes }) => strokes),
    ['thin thin', 'thin', 'thin thick'],
  )
})

test('a single staff starts with no line, and a repeat from the beginning with no sign', async () => {
  const score = written([Array.from({ length: 12 }, () => HALVES)])
  const [first = [], second = []] = await draw(
    [0, 3, 8].reduce(
      (changed, measure) =>
        setMeasureMeta(changed, measure, { repeatStart: true }),
      score,
    ),
    700,
  )
  assert.equal(numberOf(second), '9')
  const startOf = (marks: Mark[]) => marksIn(marks, 'stave')[0]?.x ?? 0
  const kinds = (marks: Mark[]) => barlines(marks).map(({ strokes }) => strokes)
  assert.deepEqual(kinds(first).slice(0, 4), [
    'thin',
    'thin',
    'thick thin',
    'thin',
  ])
  // The repeat that starts the second line stands after its clef.
  assert.equal(kinds(second)[0], 'thick thin')
  const [clef] = marksIn(second, 'clef')
  assert.ok((barlines(second)[0]?.x ?? 0) > (clef?.x ?? Infinity))
  assert.ok((barlines(first)[0]?.x ?? 0) > startOf(first) + 50)
})

test("a repeat's lines run through both staves where its sign stands", async () => {
  const whole = Array.from({ length: 8 }, () => 'C4/w')
  const score = written([whole, whole], { instrument: 'piano' })
  const [, second = []] = await draw(
    setMeasureMeta(score, 4, { repeatStart: true }),
    380,
  )
  assert.equal(numberOf(second), '5')
  const sign = barlines(second).find(({ strokes }) => strokes === 'thick thin')
  const through = second.filter(
    ({ in: groups, height }) => groups.length === 0 && height > 100,
  )
  assert.ok(sign && through.some(({ x }) => x === sign.x))
})

test('a second ending is open where the music goes on, and closed at its end', async () => {
  // How far the bracket over the last measure of a second ending turns down
  // at its right edge.
  const hooks = async (measures: number) => {
    const score = written([Array.from({ length: measures }, () => HALVES)])
    const first = setMeasureMeta(score, 0, { ending: [1], repeatEnd: true })
    const [system = []] = await draw(setMeasureMeta(first, 1, { ending: [2] }))
    const top = Math.min(...marksIn(system, 'stave').map(({ y }) => y))
    return system.filter(
      ({ in: groups, y, width, height }) =>
        groups.length === 0 && y < top && width === 1 && height > 1,
    ).length
  }
  // The first ending has two, and the second one or two.
  assert.equal(await hooks(4), 3)
  assert.equal(await hooks(2), 4)
})

const WHOLE_REST = 'e4e3'
const HALF_REST = 'e4e4'

// Where a mark is on the first staff of a system: how many half spaces it
// is below the top line.
function placeOf(marks: Mark[], mark: Mark | undefined, staff = 0): number {
  const [top = 0, second = 0] = staffLines(marks)[staff] ?? []
  return Math.round((((mark?.y ?? NaN) - top) * 2) / (second - top))
}

test('a whole rest hangs from the fourth line, and centred for a whole measure', async () => {
  const sixFour = written([['r/w C5/h', 'r/h C5/w']], { time: [6, 4] })
  const [long = []] = await draw(sixFour)
  const rest = (marks: Mark[], glyph: string) =>
    marks.find(({ text }) => text === glyph)
  assert.equal(placeOf(long, rest(long, WHOLE_REST)), 2)
  assert.equal(placeOf(long, rest(long, HALF_REST)), 4)

  const first = { part: 0, staff: 0, measure: 0, voice: 0, event: 0 }
  const silent = written([['r/q r/q r/q', 'C5/h.']], { time: [3, 4] })
  const [marked = []] = await draw(
    setDynamic(setChordSymbol(silent, first, 'Am'), first, 'p'),
  )
  const whole = rest(marked, WHOLE_REST)
  assert.equal(placeOf(marked, whole), 2)
  assert.equal(marked.filter(({ text }) => text.startsWith('e4e')).length, 1)
  assert.ok(marked.some(({ text }) => text === 'Am'))
  // Midway between the time signature and the barline, but for the half of
  // its own width.
  const signature = marksIn(marked, 'timesignature')[0]?.x ?? 0
  const barline = barlines(marked)[0]?.x ?? 0
  const middle = (signature + 15 + barline) / 2
  assert.ok(Math.abs((whole?.x ?? 0) + 6 - middle) < 12)
})

test('dynamics stand between piano staves, over sung notes, and under others', async () => {
  const first = { part: 0, staff: 0, measure: 0, voice: 0, event: 0 }
  const placeOfDynamic = async (score: Score, staff = 0) => {
    const [system = []] = await draw(
      setDynamic(score, { ...first, staff }, 'f'),
    )
    const mark = system.find(({ text }) => text === 'e522')
    const [upper = [], lower = []] = staffLines(system)
    const y = mark?.y ?? NaN
    if (y < (upper[0] ?? 0)) return 'over'
    if (lower.length === 0) return y > (upper[4] ?? 0) ? 'under' : 'on'
    return y > (upper[4] ?? 0) && y < (lower[0] ?? 0) ? 'between' : 'under'
  }
  const melody = written([[HALVES]])
  assert.equal(await placeOfDynamic(melody), 'under')
  assert.equal(await placeOfDynamic(setLyric(melody, first, 1, 'la')), 'over')
  const piano = written([[HALVES], ['C3/w']], { instrument: 'piano' })
  assert.equal(await placeOfDynamic(piano, 0), 'between')
  assert.equal(await placeOfDynamic(piano, 1), 'between')
})

test('a chord symbol has its flat and sharp signs, inside it too', async () => {
  const symbols = ['F#m7b5', 'Bb7#9', 'Ebmaj7/Bb', 'C7b9#11', 'Abb', 'sub']
  let score = written([symbols.map(() => 'C5/w')])
  symbols.forEach((symbol, measure) => {
    const at = { part: 0, staff: 0, measure, voice: 0, event: 0 }
    score = setChordSymbol(score, at, symbol)
  })
  const [system = []] = await draw(score)
  assert.deepEqual(
    system
      .filter(({ in: groups, text }) => groups.length === 0 && text)
      .map(({ text }) => text)
      .filter((text) => /[A-Zsub]/.test(text)),
    ['F♯m7♭5', 'B♭7♯9', 'E♭maj7/B♭', 'C7♭9♯11', 'A♭♭', 'sub'],
  )
})

// The path of each slur of a system. One is drawn as an outline and again
// filled in.
function slurPaths(marks: Mark[]): number[][] {
  return marksIn(marks, 'slur')
    .filter((_, index) => index % 2 === 0)
    .map(({ path }) => path)
}

test('a slur over mixed stems runs over the group, clear of its notes', async () => {
  const slurOf = async (notes: string) => {
    const [system = []] = await draw(written([[notes]]))
    const curves = slurPaths(system)
    const heads = marksIn(system, 'notehead').map(({ y }) => y)
    return { curves, highest: Math.min(...heads), lowest: Math.max(...heads) }
  }
  const mixed = await slurOf('(G4/q C5/q E5/q A4/q)')
  const [, startY = NaN, , controlY = NaN, , , , endY = NaN] =
    mixed.curves[0] ?? []
  assert.equal(mixed.curves.length, 1)
  // The top of the curve is three quarters of the way to its controls.
  const top = (startY + endY) / 8 + (controlY * 3) / 4
  assert.ok(top < mixed.highest - 5)
  assert.ok(controlY < startY && controlY < endY)

  const allUp = await slurOf('(F4/q G4/q A4/q G4/q)')
  assert.ok((allUp.curves[0]?.[1] ?? 0) > allUp.lowest - 5)
  const allDown = await slurOf('(D5/q E5/q F5/q D5/q)')
  assert.ok((allDown.curves[0]?.[1] ?? Infinity) < allDown.highest + 15)
  assert.ok((allDown.curves[0]?.[3] ?? Infinity) < allDown.highest)
})

test('a slur that starts where another ends is drawn from there', async () => {
  const [system = []] = await draw(written([['(D5/q E5/q ()F5/q D5/q)']]))
  const heads = marksIn(system, 'notehead').map(({ x }) => x)
  const spans = slurPaths(system).map((path) => [
    heads.findLastIndex((x) => x < (path[0] ?? 0)),
    heads.findIndex((x) => x > (path[6] ?? 0) - 5),
  ])
  assert.deepEqual(spans, [
    [0, 2],
    [2, 3],
  ])
})

// A score with each syllable of a verse set on a note of its first staff,
// given as the measure and event it goes on.
function sung(
  score: Score,
  verse: number,
  syllables: [measure: number, event: number, typed: string][],
): Score {
  return syllables.reduce(
    (set, [measure, event, typed]) =>
      setLyric(
        set,
        { part: 0, staff: 0, measure, voice: 0, event },
        verse,
        typed,
      ),
    score,
  )
}

test('a held syllable has a line to the last note it is held over, under no slur, and one on tied notes to the last of them', async () => {
  const notes = written([['C5/q D5/q E5/q F5/q', 'G5/h~ G5/q r/q', HALVES]])
  const voice = { part: 0, staff: 0, measure: 0, voice: 0 }
  const [system = []] = await draw(
    layVerses(
      notes,
      sungPlaces(notes, voice),
      readVerses('oh__ my love sing-ing'),
    ),
  )
  const heads = marksIn(system, 'notehead')
  const words = system.filter(({ text }) => /^[a-z]+$/.test(text) && text)
  const lines = marksIn(system, 'extender')
  assert.equal(lines.length, 2)
  const [oh, , love] = words.filter(({ size }) => size > 0)
  for (const [line, word, last] of [
    [lines[0], oh, heads[2]],
    [lines[1], love, heads[5]],
  ] as const) {
    assert.equal(line?.y, word?.y)
    assert.ok((line?.x ?? 0) > (word?.x ?? Infinity))
    const end = (line?.x ?? 0) + (line?.width ?? 0)
    assert.ok(end > (last?.x ?? Infinity) && end < (last?.x ?? 0) + 15)
  }
})

test('a syllable held into the next line goes on there', async () => {
  const measures = Array.from({ length: 6 }, () => 'C5/w')
  const tune = written([measures.with(3, 'C5/w~')])
  const [first = [], second = []] = await draw(
    sung(tune, 1, [
      [3, 0, 'long'],
      [5, 0, 'word'],
    ]),
    400,
  )
  assert.equal(numberOf(second), '5')
  const [leaving] = marksIn(first, 'extender')
  const [arriving] = marksIn(second, 'extender')
  const [clef] = marksIn(second, 'clef')
  const [head] = marksIn(second, 'notehead')
  assert.ok(leaving)
  assert.ok((arriving?.x ?? 0) > (clef?.x ?? Infinity))
  const end = (arriving?.x ?? 0) + (arriving?.width ?? 0)
  assert.ok(end > (head?.x ?? Infinity) && end < (head?.x ?? 0) + 20)
})

// The rules for what joins the syllables of sung words, as two programs'
// handbooks give them. Sibelius Reference, "Some engraving rules for
// lyrics": "Syllables sung to different notes are separated by one or more
// hyphens." and "If the last syllable of a word continues over several
// notes, a “lyric line” is drawn after the final syllable along the notes
// sung to that syllable. Any punctuation after the final syllable comes
// before the lyric line." Dorico's manual: "Lyric extender lines end at the
// right edge of the last notehead to which they apply." LilyPond's
// notation reference: "When a melisma occurs on a syllable other than the
// last one in a word, that syllable is usually joined to the following one
// with a hyphenated line."
test('a verse laid from its text has a hyphen midway between the syllables of a word, and a line after a word held along a slur to the right edge of its last note', async () => {
  const tune = written([
    ['C5/q (D5/q E5/q) F5/q', 'G5/q A5/q (G5/q F5/q)', 'E5/h D5/h'],
  ])
  const voice = { part: 0, staff: 0, measure: 0, voice: 0 }
  const [system = []] = await draw(
    layVerses(
      tune,
      sungPlaces(tune, voice),
      readVerses('Oh love,_ glo-ri-a a--men'),
    ),
  )
  const word = (text: string, nth = 0): Box => {
    const found = system.filter((mark) => mark.text === text)[nth]
    assert.ok(found, `${text} is drawn`)
    return found.box
  }
  const hyphens = system.filter(({ text }) => text === '-')
  const midway = (before: Box, after: Box) =>
    Math.round((before.right + after.left) / 2)
  const middleOf = (mark?: Mark) =>
    mark ? Math.round((mark.box.left + mark.box.right) / 2) : undefined

  assert.equal(hyphens.length, 3)
  assert.equal(middleOf(hyphens[0]), midway(word('glo'), word('ri')))
  assert.equal(middleOf(hyphens[1]), midway(word('ri'), word('a')))
  // The second syllable of "amen" is two notes on, and the word still has
  // its hyphen, not a line, though a slur holds its first syllable.
  assert.equal(middleOf(hyphens[2]), midway(word('a', 1), word('men')))

  const heads = marksIn(system, 'notehead').filter(({ text }) => isHead(text))
  const lines = marksIn(system, 'extender')
  assert.equal(lines.length, 1)
  const [line] = lines
  assert.ok(line)
  const comma = word('love,')
  assert.ok(line.x > comma.right && line.x < comma.right + 4)
  assert.ok(line.y > comma.top && line.y <= comma.bottom)
  assert.equal(
    Math.round(line.x + line.width),
    Math.round(heads[2]?.box.right ?? 0),
  )
})

test('verses are numbered where there are several', async () => {
  const numbersOf = async (score: Score) => {
    const [system = []] = await draw(score)
    return marksIn(system, 'verse-number').map(({ text }) => text)
  }
  const one = sung(written([[HALVES]]), 1, [
    [0, 0, 'one'],
    [0, 1, 'verse'],
  ])
  assert.deepEqual(await numbersOf(one), [])
  assert.deepEqual(await numbersOf(sung(one, 2, [[0, 0, 'two']])), ['1.', '2.'])
  assert.deepEqual(await numbersOf(sung(one, 2, [[0, 0, '2. two']])), ['1.'])
})

test('a guitar score says which tuning and capo it is for', async () => {
  const score = written([['E3/w', 'E3/w']], { instrument: 'guitar' })
  const setupOf = async (change: Partial<Part>) => {
    const parts = score.parts.map((part) => ({ ...part, ...change }))
    const [system = []] = await draw({ ...score, parts })
    const top = staffLines(system)[0]?.[0] ?? 0
    return system
      .filter(({ text }) => /Capo|Tuning/.test(text))
      .map(({ text, y }) => (y < top ? text : 'not over the staff'))
  }
  assert.deepEqual(await setupOf({}), [])
  assert.deepEqual(await setupOf({ capo: 2 }), ['Capo 2'])
  assert.deepEqual(await setupOf({ tuning: [38, 45, 50, 55, 59, 64] }), [
    'Tuning: D A D G B E',
  ])
  assert.deepEqual(
    await setupOf({ tuning: [39, 44, 49, 54, 58, 63], capo: 1 }),
    ['Tuning: E♭ A♭ D♭ G♭ B♭ E♭ · Capo 1'],
  )
})

test('an articulation stands at the head of a note whose stem a beam turned', async () => {
  // Alone, the A has its stem up. The beam to the F turns it down.
  const at = { part: 0, staff: 0, measure: 0, voice: 0, event: 0 }
  const score = written([['A4/e F5/e r/q r/h']])
  const [system = []] = await draw(toggleArticulation(score, [at], 'accent'))
  const accent = system.find(({ text }) => /^e4a[01]$/.test(text))
  const [head] = marksIn(system, 'notehead')
  assert.ok((accent?.y ?? Infinity) < (head?.y ?? 0))
})

function showing(score: Score, change: Partial<Part>): Score {
  return {
    ...score,
    parts: score.parts.map((part) => ({ ...part, ...change })),
  }
}

// The x of the left edge of the first noteheads of a system.
function headsOf(system: Mark[], count: number): number[] {
  return marksIn(system, 'notehead')
    .slice(0, count)
    .map(({ x }) => x)
}

const HEAD_WIDTH = 12

// Each hole of a recorder drawn as a circle, and whether it is filled in,
// half filled, or empty.
type DrawnHole = { x: number; y: number; radius: number; mark: string }
type DrawnFingering = { left: number; right: number; x: number; holes: string }

// The recorder fingerings of a system, from the left. Each is ten circles:
// the thumb hole, five holes, and two pairs.
function fingeringsOf(system: Mark[]): DrawnFingering[] {
  const circles: DrawnHole[] = []
  for (const { path, isOutline } of marksIn(system, 'fingering')) {
    const [fromX = NaN, fromY = NaN, radius = NaN] = path
    const [toX = NaN, toY = NaN] = path.slice(7)
    const [x, y] = [(fromX + toX) / 2, (fromY + toY) / 2]
    const last = circles.at(-1)
    const isSame = last && Math.hypot(last.x - x, last.y - y) < 0.1
    // A half-open hole is a filled half and then an outline around it.
    if (isSame) last.mark = '/'
    else circles.push({ x, y, radius, mark: isOutline ? 'o' : 'x' })
  }
  const drawn: DrawnFingering[] = []
  for (let start = 0; start < circles.length; start += 10) {
    const own = circles.slice(start, start + 10)
    const [six, alsoSix, seven, alsoSeven] = own.slice(6).map((c) => c.mark)
    const pair = (a?: string, b?: string) => (a === b ? a : '/')
    const left = Math.min(...own.map(({ x, radius }) => x - radius))
    const right = Math.max(...own.map(({ x, radius }) => x + radius))
    drawn.push({
      left,
      right,
      x: (left + right) / 2,
      holes:
        own
          .slice(0, 6)
          .map(({ mark }) => mark)
          .join('') +
        pair(six, alsoSix) +
        pair(seven, alsoSeven),
    })
  }
  return drawn
}

function assertUnderHeads(xs: number[], heads: number[]) {
  assert.equal(xs.length, heads.length)
  xs.forEach((x, index) => {
    const middle = (heads[index] ?? NaN) + HEAD_WIDTH / 2
    assert.ok(Math.abs(x - middle) < HEAD_WIDTH / 2, `${x} is under ${middle}`)
  })
}

test("tablature under a piano's first staff has its right hand's frets under the notes", async () => {
  const [system = []] = await draw(showing(odeToJoy(), { showTab: true }))
  const frets = marksIn(system, 'tabnote').filter(({ text }) => text)
  assert.deepEqual(
    frets.slice(0, 4).map(({ text }) => text),
    ['0', '0', '1', '3'],
  )
  const heads = headsOf(system, 4)
  // A one-digit fret is about half as wide as a notehead.
  assertUnderHeads(
    frets.slice(0, 4).map(({ x }) => x + 4),
    heads,
  )
  const [upper = [], tablature = [], lower = []] = staffLines(system)
  // The six strings are read as five lines and the one left over.
  assert.equal(new Set(frets.slice(0, 4).map(({ y }) => y)).size, 1)
  const [first] = frets
  assert.ok(Math.abs((first?.y ?? 0) - (tablature[0] ?? 0)) < 7)
  assert.ok((upper.at(-1) ?? 0) < (tablature[0] ?? 0))
  assert.ok(lower.length > 0)
})

test('recorder fingerings stand under the notes, as a soprano reads the staff', async () => {
  const [system = []] = await draw(
    showing(odeToJoy(), { showFingerings: true }),
  )
  const drawn = fingeringsOf(system).slice(0, 4)
  // E5, E5, F5, and G5 on a soprano in baroque fingering: the thumb, then
  // holes 1 to 7.
  assert.deepEqual(
    drawn.map(({ holes }) => holes),
    ['xxxxxxoo', 'xxxxxxoo', 'xxxxxoxx', 'xxxxoooo'],
  )
  assertUnderHeads(
    drawn.map(({ x }) => x),
    headsOf(system, 4),
  )
})

test('the name of each note stands under it', async () => {
  const [system = []] = await draw(showing(odeToJoy(), { showNoteNames: true }))
  const names = marksIn(system, 'note-name').slice(0, 4)
  assert.deepEqual(
    names.map(({ text }) => text),
    ['E', 'E', 'F', 'G'],
  )
  assertUnderHeads(
    names.map(({ x }) => x + 4),
    headsOf(system, 4),
  )
})

test('a thumb hole half open and one of a pair closed are drawn as such', async () => {
  const score = written([['E5/h D#4/h']])
  const [system = []] = await draw(showing(score, { showFingerings: true }))
  assert.deepEqual(
    fingeringsOf(system).map(({ holes }) => holes),
    ['/xxxxxoo', 'xxxxxx/o'],
  )
})

test('a rest and a note tied from the one before have no fingering, and a note off the recorder a dash', async () => {
  const score = written([['G4/q~ G4/q r/q B3/q']])
  const [system = []] = await draw(showing(score, { showFingerings: true }))
  const [first] = headsOf(system, 1)
  const drawn = fingeringsOf(system)
  assert.deepEqual(
    drawn.map(({ holes }) => holes),
    ['xxxxoooo'],
  )
  assertUnderHeads(
    drawn.map(({ x }) => x),
    [first ?? NaN],
  )
  assert.equal(marksIn(system, 'no-fingering').length, 1)
})

test('fingerings of quick notes on a narrow page are smaller and do not meet', async () => {
  const sixteenths = Array.from({ length: 4 }, () => 'Bb4/s Bb4/s F#4/s G4/s')
  const measure = sixteenths.join(' ')
  const widthsOf = async (measures: string[]) => {
    const score = showing(written([measures]), { showFingerings: true })
    const systems = (await draw(score, 380)).map(fingeringsOf)
    for (const line of systems) {
      line.slice(1).forEach(({ left }, index) => {
        assert.ok((line[index]?.right ?? NaN) < left)
      })
    }
    return systems.flat().map(({ left, right }) => right - left)
  }
  const quick = await widthsOf([measure, measure, 'G4/w'])
  assert.equal(quick.length, 33)
  const [slow = NaN] = await widthsOf(['G4/w'])
  assert.ok((quick[0] ?? NaN) < slow)
  // No smaller than a notehead is wide.
  assert.ok((quick[0] ?? NaN) >= HEAD_WIDTH)
})

test('the rows take room only while they are on, and leave no trace when off', async () => {
  const score = odeToJoy()
  const never = await draw(score)
  const off = { showTab: false, showFingerings: false, showNoteNames: false }
  assert.deepEqual(await draw(showing(score, off)), never)
  const lowerStaff = async (change: Partial<Part>) =>
    (await draw(showing(score, change)))[0]
      ?.filter((mark) => mark.in.includes('clef') && mark.text === F_CLEF)
      .map(({ y }) => y)[0] ?? 0
  const plain = await lowerStaff(off)
  const names = await lowerStaff({ showNoteNames: true })
  const fingerings = await lowerStaff({ showFingerings: true })
  const both = await lowerStaff({ showNoteNames: true, showFingerings: true })
  assert.ok(plain < names)
  assert.ok(names < fingerings)
  assert.ok(fingerings < both)
})

// A voice's events in a staff's first measure, each note of each given a
// finger, a plucking finger's letter, or both as '2i', or '-' for none.
function fingered(
  score: Score,
  voice: Omit<EventRef, 'event'>,
  fingers: string[][],
): Score {
  let next = score
  fingers.forEach((notes, event) => {
    notes.forEach((typed, note) => {
      const [, number, letter] = /^(\d?)([pima]?)$/.exec(typed) ?? []
      const at = { ...voice, event }
      if (number) next = setFinger(next, at, note, Number(number) as Finger)
      if (letter) next = setPluck(next, at, note, letter as PluckingFinger)
    })
  })
  return next
}

const UPPER = { part: 0, staff: 0, measure: 0, voice: 0 }
const UPPER_FIRST = { ...UPPER, event: 0 }
const LOWER = { part: 0, staff: 1, measure: 0, voice: 0 }
const SECOND_VOICE = { part: 0, staff: 0, measure: 0, voice: 1 }

// A staff's top and bottom lines. A line is drawn half a unit under its y.
function edgesOf(staff: number[] | undefined): { top: number; bottom: number } {
  return {
    top: Math.floor(staff?.[0] ?? NaN),
    bottom: Math.floor(staff?.at(-1) ?? NaN),
  }
}

// A finger's number is about half as wide as a notehead, a staff space
// high, and stands on its y. A fermata is two heads wide and a space and a
// half high, and its y is its edge nearer the note.
const NUMBER_WIDTH = 7
const NUMBER_HEIGHT = 10
const FERMATA_WIDTH = 24
const FERMATA_HEIGHT = 15
const FERMATA_OVER = 'e4c0'
const FORTE = 'e522'
const FERMATA_UNDER = 'e4c1'
const TUPLET_THREE = 'e883'

test("a five-finger scale has each hand's numbers outside its staff, over the right hand's notes and under the left's", async () => {
  const scale = written(
    [['C4/q D4/q E4/q F4/q G4/q'], ['C3/q D3/q E3/q F3/q G3/q']],
    { instrument: 'piano', time: [5, 4] },
  )
  const upward = [['1'], ['2'], ['3'], ['4'], ['5']]
  const score = fingered(
    fingered(scale, UPPER, upward),
    LOWER,
    upward.toReversed(),
  )
  const [system = []] = await draw(score)
  const numbers = marksIn(system, 'finger')
  assert.deepEqual(
    numbers.map(({ text }) => text),
    ['1', '2', '3', '4', '5', '5', '4', '3', '2', '1'],
  )
  assertUnderHeads(
    numbers.map(({ x }) => x + NUMBER_WIDTH / 2),
    headsOf(system, 10),
  )
  const [upper, lower] = staffLines(system).map(edgesOf)
  assert.ok(upper && lower)
  // A number is half a space clear of the staff, or of the end of a stem
  // that reaches out of it. A stem is three and a half spaces long, so the
  // one up from G4, on the second line, ends half a space over the staff.
  assert.deepEqual(
    numbers.slice(0, 5).map(({ y }) => upper.top - y),
    [5, 5, 5, 5, 10],
  )
  // Under the left hand a number's foot is a space farther than its head.
  // C3 has its stem up. D3, on the middle line, has it down, to a space
  // and a half under the staff, and each note above it half a space less.
  assert.deepEqual(
    numbers.slice(5).map(({ y }) => y - lower.bottom),
    [15, 30, 25, 20, 15],
  )
})

test("the numbers of a chord stack in the order of its notes, the lowest note's at the bottom", async () => {
  const chords = written([['C4+E4+G4/w'], ['C3+E3+G3/w']], {
    instrument: 'piano',
  })
  const score = fingered(fingered(chords, UPPER, [['1', '3', '5']]), LOWER, [
    ['5', '3', '1'],
  ])
  const [system = []] = await draw(score)
  const numbers = marksIn(system, 'finger')
  const [upper, lower] = staffLines(system).map(edgesOf)
  assert.ok(upper && lower)
  // From the staff outward, a space and a half from one to the next.
  assert.deepEqual(
    numbers.slice(0, 3).map(({ text, y }) => [text, upper.top - y]),
    [
      ['1', 5],
      ['3', 20],
      ['5', 35],
    ],
  )
  assert.deepEqual(
    numbers.slice(3).map(({ text, y }) => [text, y - lower.bottom]),
    [
      ['1', 15],
      ['3', 30],
      ['5', 45],
    ],
  )
  const [right = NaN, , , left = NaN] = headsOf(system, 6)
  assertUnderHeads(
    numbers.map(({ x }) => x + NUMBER_WIDTH / 2),
    [right, right, right, left, left, left],
  )
})

test("a crossing hand's number stands on the side it is given", async () => {
  const crossing = written([['r/w'], ['C4/w']], { instrument: 'piano' })
  const [part] = crossing.parts
  const event = part?.staves[1]?.measures[0]?.voices[0]?.events[0]
  assert.ok(part && event)
  const [system = []] = await draw({
    ...crossing,
    parts: [
      {
        ...part,
        staves: part.staves.map((staff, index) =>
          index === 0
            ? staff
            : {
                measures: [
                  {
                    clef: 'bass',
                    voices: [
                      {
                        events: [
                          {
                            ...event,
                            notes: [
                              {
                                step: 'C',
                                alter: 0,
                                octave: 4,
                                finger: 2,
                                fingerSide: 'above',
                              },
                            ],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
        ),
      },
    ],
  })
  const [number] = marksIn(system, 'finger')
  const [, lower] = staffLines(system).map(edgesOf)
  const head = marksIn(system, 'notehead').find(({ text }) => isHead(text))
  assert.ok(number && lower && head)
  // Middle C is a space over the bass staff, and its head half a space
  // more: the number is half a space clear of the head.
  assert.equal(head.y, lower.top - 10)
  assert.equal(lower.top - number.y, 20)
})

test("a guitar's fretting fingers stand left of their heads and signs, and its plucking fingers over the notes", async () => {
  const notes = written([['E3/q G#3/q B3/q E4/q']], { instrument: 'guitar' })
  const score = fingered(notes, UPPER, [['0p'], ['1i'], ['0m'], ['0a']])
  const [system = []] = await draw(score)
  const heads = marksIn(system, 'notehead').filter(({ text }) => isHead(text))
  const sharp = marksIn(system, 'notehead').find(({ text }) => text === SHARP)
  const fretting = marksIn(system, 'notehead').filter(({ text }) =>
    /^\d$/.test(text),
  )
  assert.deepEqual(
    fretting.map(({ text }) => text),
    ['0', '1', '0', '0'],
  )
  assert.ok(sharp)
  fretting.forEach((number, index) => {
    const head = heads[index]
    assert.ok(head)
    // The number ends before the head begins, or before the sharp does,
    // within a head's width of it.
    const before = index === 1 ? sharp.x : head.x
    const gap = before - (number.x + NUMBER_WIDTH)
    assert.ok(gap > 0 && gap < HEAD_WIDTH, `${number.text} is ${gap} before`)
    // Its middle is level with the head's: it stands half its height under.
    assert.ok(Math.abs(number.y - NUMBER_HEIGHT / 2 - head.y) < 1.5)
  })
  const letters = marksIn(system, 'pluck')
  assert.deepEqual(
    letters.map(({ text }) => text),
    ['p', 'i', 'm', 'a'],
  )
  assertUnderHeads(
    letters.map(({ x }) => x + NUMBER_WIDTH / 2),
    heads.map(({ x }) => x),
  )
  const [staff] = staffLines(system).map(edgesOf)
  assert.ok(staff)
  // A letter stands 3 over the foot of its room for the tail of the p. Its
  // room is half a space clear of the staff, or of the stem up from the
  // G sharp, which ends half a space over the staff.
  assert.deepEqual(
    letters.map(({ y }) => staff.top - y),
    [8, 13, 8, 8],
  )
})

test('a fermata stands over a note, over a rest, and under the note of a lower voice', async () => {
  const two = written([['B4/h r/h | r/h E4/h', 'r/w']])
  const score = toggleFermata(two, [
    { ...UPPER, event: 0 },
    { ...UPPER, event: 1 },
    { ...SECOND_VOICE, event: 1 },
    { ...UPPER, measure: 1, event: 0 },
  ])
  const [system = []] = await draw(score)
  const fermatas = marksIn(system, 'fermata')
  assert.deepEqual(
    fermatas.map(({ text }) => text),
    [FERMATA_OVER, FERMATA_OVER, FERMATA_UNDER, FERMATA_OVER],
  )
  const [staff] = staffLines(system).map(edgesOf)
  const heads = marksIn(system, 'notehead').filter(({ text }) => isHead(text))
  const rests = marksIn(system, 'stavenote').filter(({ text }) =>
    /^e4e[34]$/.test(text),
  )
  const [upper, lower] = heads
  const [restBeside, , wholeRest] = rests
  assert.ok(staff && upper && lower && restBeside && wholeRest)
  const [overNote, overRest, underNote, overMeasure] = fermatas
  assert.ok(overNote && overRest && underNote && overMeasure)
  // With two voices the upper one's stems go up: from the B on the middle
  // line, to a space and a half over the staff. The fermata is half a
  // space clear of it.
  assert.equal(staff.top - overNote.y, 20)
  assert.ok(Math.abs(overNote.x + FERMATA_WIDTH / 2 - (upper.x + 6)) < 1.5)
  // The upper voice's rest stands on the top line, a space out of it.
  assert.ok(overRest.y < staff.top - 5)
  assert.ok(Math.abs(overRest.x + FERMATA_WIDTH / 2 - (restBeside.x + 6)) < 3)
  // The lower voice's stems go down: from the E on the bottom line, to
  // three and a half spaces under the staff.
  assert.equal(underNote.y - staff.bottom, 40)
  assert.ok(Math.abs(underNote.x + FERMATA_WIDTH / 2 - (lower.x + 6)) < 1.5)
  // A measure of rest is one centred rest, with the fermata over it, half a
  // space clear of the staff.
  assert.equal(staff.top - overMeasure.y, 5)
  assert.ok(Math.abs(overMeasure.x + FERMATA_WIDTH / 2 - (wholeRest.x + 6)) < 3)
})

// Where a slur, drawn as a curve from its first two numbers to its seventh
// and eighth, is at an x.
function slurAt(slur: Mark, x: number): number {
  const [x0 = NaN, y0 = NaN, x1 = NaN, y1 = NaN] = slur.path
  const [x2 = NaN, y2 = NaN, x3 = NaN, y3 = NaN] = slur.path.slice(4)
  const along = (a: number, b: number, c: number, d: number, t: number) =>
    (1 - t) ** 3 * a +
    3 * (1 - t) ** 2 * t * b +
    3 * (1 - t) * t ** 2 * c +
    t ** 3 * d
  let [low, high] = [0, 1]
  for (let step = 0; step < 30; step += 1) {
    const middle = (low + high) / 2
    if (along(x0, x1, x2, x3, middle) < x) low = middle
    else high = middle
  }
  return along(y0, y1, y2, y3, low)
}

test('finger numbers and a fermata keep clear of a slur, a dynamic, and a chord symbol over the staff', async () => {
  const first = { ...UPPER, event: 0 }
  let score = written([['(C5/q D5/q E5/q) G5/q'], ['C3/w']], {
    instrument: 'piano',
  })
  score = fingered(score, UPPER, [['1'], ['2'], ['3'], ['5']])
  score = toggleFermata(score, [{ ...UPPER, event: 3 }])
  score = setChordSymbol(score, first, 'C')
  // A dynamic stands over sung notes.
  score = setLyric(score, first, 1, 'la')
  score = setDynamic(score, first, 'f')
  const [system = []] = await draw(score)
  const [slur] = marksIn(system, 'slur')
  const numbers = marksIn(system, 'finger')
  const [fermata] = marksIn(system, 'fermata')
  const [, d5] = marksIn(system, 'notehead').filter(({ text }) => isHead(text))
  const [one, two, three, five] = numbers
  assert.ok(slur && d5 && one && two && three && five && fermata)
  assert.equal(numbers.length, 4)
  // The slur lies over the heads of these stems down, and the 2 in the
  // middle of it stands over the slur.
  for (const x of [two.x, two.x + NUMBER_WIDTH]) {
    assert.ok(slurAt(slur, x) < d5.y, 'the slur is over the head')
    assert.ok(two.y < slurAt(slur, x), 'the 2 is over the slur')
  }
  // From the notes up: the numbers, the fermata over the 5 and the dynamic
  // over the 1, then over them all the chord symbol.
  assert.equal(fermata.text, FERMATA_OVER)
  assert.ok(fermata.y < five.y - NUMBER_HEIGHT)
  const highest = Math.min(
    fermata.y - FERMATA_HEIGHT,
    ...numbers.map(({ y }) => y - NUMBER_HEIGHT),
  )
  const dynamic = system.find(({ text }) => text === FORTE)
  const symbol = system.find(({ text }) => text === 'C')
  assert.ok(dynamic && symbol)
  assert.ok(dynamic.y < one.y - NUMBER_HEIGHT, 'the dynamic is over the 1')
  assert.ok(symbol.y < highest, 'the chord symbol is over the marks')
})

test('a chord symbol stands clear of a beam over the notes under it', async () => {
  // The low A turns the stems of the high E up, and its beam over the staff.
  const score = setChordSymbol(
    written([['E5+A3/e C5/e A4/q r/h']]),
    { ...UPPER, event: 0 },
    'Am',
  )
  const [system = []] = await draw(score)
  const symbol = system.find(({ text }) => text === 'Am')
  const [bar] = marksIn(system, 'beam').filter(({ isOutline }) => !isOutline)
  assert.ok(symbol && bar)
  const heights = bar.path.filter((_, index) => index % 2 === 1)
  assert.ok(symbol.y < Math.min(...heights))
})

test("a lower voice's number and fermata keep clear of the words and the rows under the staff", async () => {
  let score = written([['G5/h G5/h | r/h E4/h'], ['C3/w']], {
    instrument: 'piano',
  })
  score = fingered(score, SECOND_VOICE, [[], ['1']])
  score = toggleFermata(score, [{ ...SECOND_VOICE, event: 1 }])
  score = setLyric(score, { ...UPPER, event: 0 }, 1, 'la')
  score = showing(score, { showNoteNames: true, showFingerings: true })
  const [system = []] = await draw(score)
  const [number] = marksIn(system, 'finger')
  const [fermata] = marksIn(system, 'fermata')
  const [upper] = staffLines(system).map(edgesOf)
  assert.ok(number && fermata && upper)
  // From the notes down: the number under the stem's end, the fermata,
  // then the words, the names of the notes, and the fingerings.
  assert.equal(fermata.text, FERMATA_UNDER)
  assert.ok(number.y - NUMBER_HEIGHT > upper.bottom)
  assert.ok(fermata.y > number.y)
  const lowest = fermata.y + FERMATA_HEIGHT
  const word = system.find(({ text }) => text === 'la')
  const [name] = marksIn(system, 'note-name')
  const holes = marksIn(system, 'fingering').map(({ y }) => y)
  assert.ok(word && name && holes.length > 0)
  // A word and a name are a space high over their y.
  assert.ok(word.y - 10 > lowest, 'the words are under the marks')
  assert.ok(name.y - 10 > lowest, 'the names are under the marks')
  assert.ok(Math.min(...holes) - 5 > lowest, 'the fingerings are under them')
})

test("a guitar's lower voice has its plucking fingers and fermata over its tablature", async () => {
  let score = written([['E4/h G4/h | E3/h A3/h']], { instrument: 'guitar' })
  score = fingered(score, SECOND_VOICE, [['p'], ['p']])
  score = toggleFermata(score, [{ ...SECOND_VOICE, event: 1 }])
  const [system = []] = await draw(showing(score, { showTab: true }))
  const letters = marksIn(system, 'pluck')
  const [fermata] = marksIn(system, 'fermata')
  const [staff, tablature] = staffLines(system).map(edgesOf)
  assert.ok(fermata && staff && tablature)
  assert.equal(letters.length, 2)
  assert.equal(fermata.text, FERMATA_UNDER)
  const [, held] = letters
  assert.ok(held)
  // Under the staff, the letter is nearer its note than the fermata is.
  for (const { y } of letters) assert.ok(y > staff.bottom)
  assert.ok(fermata.y > held.y - NUMBER_HEIGHT)
  assert.ok(fermata.y + FERMATA_HEIGHT < tablature.top)
})

// A tuplet's number, and the lines of its bracket: each half of it, then the
// legs at its ends.
function tupletOf(system: Mark[]): { number: Mark; bracket: Mark[] } {
  const marks = marksIn(system, 'tuplet')
  const number = marks.find(({ text }) => text === TUPLET_THREE)
  assert.ok(number)
  return { number, bracket: marks.filter(({ text }) => text === '') }
}

test("a right hand's triplet has its fingers next to the beam and its number over them", async () => {
  const triplet = written([['E4/e3 F4/e3 G4/e3 r/q r/h'], ['r/w']], {
    instrument: 'piano',
  })
  const [system = []] = await draw(
    fingered(triplet, UPPER, [['1'], ['2'], ['3']]),
  )
  const fingers = marksIn(system, 'finger')
  const { number, bracket } = tupletOf(system)
  const [upper] = staffLines(system).map(edgesOf)
  assert.ok(upper)
  assert.deepEqual(bracket, [])
  // The beam ends half a space over the staff, and the fingers stand half a
  // space over that, in a line.
  assert.deepEqual(
    fingers.map(({ text, y }) => [text, upper.top - Math.round(y)]),
    [
      ['1', 10],
      ['2', 10],
      ['3', 10],
    ],
  )
  // A finger's number is a space high, and the triplet's stands half a space
  // over it.
  assert.equal(upper.top - Math.round(number.y), 26)
})

test("a left hand's triplet has its fingers next to the beam and its number under them", async () => {
  const triplet = written([['r/w'], ['F3/e3 G3/e3 A3/e3 r/q r/h']], {
    instrument: 'piano',
  })
  const [system = []] = await draw(
    fingered(triplet, LOWER, [['3'], ['2'], ['1']]),
  )
  const fingers = marksIn(system, 'finger')
  const { number } = tupletOf(system)
  const [, lower] = staffLines(system).map(edgesOf)
  assert.ok(lower)
  assert.deepEqual(
    fingers.map(({ text, y }) => [text, Math.round(y) - lower.bottom]),
    [
      ['3', 20],
      ['2', 20],
      ['1', 20],
    ],
  )
  // The triplet's number is a space and a half high over its y.
  assert.equal(Math.round(number.y) - lower.bottom, 40)
})

test("a second voice's triplet has its fingers and its number under the staff", async () => {
  const two = written([['C5/w | C4/e3 D4/e3 E4/e3 r/q r/h'], ['r/w']], {
    instrument: 'piano',
  })
  const [system = []] = await draw(
    fingered(two, SECOND_VOICE, [['1'], ['2'], ['3']]),
  )
  const fingers = marksIn(system, 'finger')
  const { number } = tupletOf(system)
  const [upper] = staffLines(system).map(edgesOf)
  assert.ok(upper)
  // The stems go down from middle C, a space under the staff.
  assert.deepEqual(
    fingers.map(({ text, y }) => [text, Math.round(y) - upper.bottom]),
    [
      ['1', 60],
      ['2', 60],
      ['3', 60],
    ],
  )
  assert.equal(Math.round(number.y) - upper.bottom, 80)
})

// How far under a staff's bottom line the ink of a text starts and ends.
function inkUnder({ ink: [ink] }: Mark, staffBottom: number): number[] {
  assert.ok(ink)
  return [ink.top, ink.bottom].map((y) => Math.round(y - staffBottom))
}

test('a triplet beamed under its notes has its number at the beam, and the lyrics under that', async () => {
  let score = written([['C5/e3 D5/e3 E5/e3 r/q r/h']])
  score = setLyric(score, at(0, 0, 0), 1, 'glad')
  score = setLyric(score, at(0, 0, 1), 1, 'ness')
  const [system = []] = await draw(score)
  const { number, bracket } = tupletOf(system)
  const [staff] = staffLines(system).map(edgesOf)
  const words = system.filter(({ text }) => ['glad', 'ness'].includes(text))
  assert.ok(staff)
  assert.deepEqual(bracket, [])
  // The stem of the C ends a space under the staff, and the number is a space
  // under that. The words are on one line, half a space under the number
  // at the tall letters of the first.
  assert.deepEqual(inkUnder(number, staff.bottom), [15, 31])
  assert.deepEqual(
    words.map((word) => inkUnder(word, staff.bottom)),
    [
      [36, 52],
      [41, 49],
    ],
  )
})

test('a triplet beamed under its notes has its number at the beam, and the names of the notes under that', async () => {
  const score = written([['C5/e3 D5/e3 E5/e3 r/q r/h']])
  const named = {
    ...score,
    parts: score.parts.map((part) => ({ ...part, showNoteNames: true })),
  }
  const [system = []] = await draw(named)
  const { number } = tupletOf(system)
  const [staff] = staffLines(system).map(edgesOf)
  assert.ok(staff)
  assert.deepEqual(inkUnder(number, staff.bottom), [15, 31])
  // The names are a space under the number.
  assert.deepEqual(
    marksIn(system, 'note-name').map((name) => [
      name.text,
      ...inkUnder(name, staff.bottom),
    ]),
    [
      ['C', 41, 52],
      ['D', 41, 52],
      ['E', 41, 52],
    ],
  )
})

test('no tuplet meets the lyrics, the chord symbols, or the names of the notes, whatever its notes', async () => {
  const staves = [
    ...['A5/e3 F5/e3 C6/e3', 'E4/e3 G4/e3 A4/e3', 'F4/q3 D5/e3'],
    ...['E5/q3 G5/q3 C5/q3', 'E5/e3 r/e3 C5/e3', 'B3/e3 G4/e3 E4/e3'],
    ...['D5/e3 B4/q3', 'B4/e3 F5/e3 E4/e3', 'G5/e3 E4/e3 F5/e3'],
  ].map((triplet) => `${triplet} r/q r/q r/q`.split(' '))
  const measures = staves.map((tokens) => {
    // A triplet of quarters fills a half note.
    const isLong = tokens.filter((token) => token === 'E5/q3').length > 0
    return (isLong ? tokens.slice(0, -1) : tokens).join(' ')
  })
  let score = written([measures])
  measures.forEach((_, measure) => {
    score = setLyric(score, at(0, measure, 0), 1, 'long')
    score = setLyric(score, at(0, measure, 1), 1, 'words')
    score = setChordSymbol(score, at(0, measure, 0), 'Gmaj7')
  })
  const named = {
    ...score,
    parts: score.parts.map((part) => ({ ...part, showNoteNames: true })),
  }
  const isText = ({ text }: Mark) => /^(long|words|Gmaj7|[A-G])$/.test(text)
  const systems = await draw(named, 700)
  const meeting = systems.flatMap((system) =>
    marksIn(system, 'tuplet').flatMap((mark) =>
      system
        .filter((other) => isText(other) && meet(mark, other))
        .map((other) => `${mark.text} on ${other.text}`),
    ),
  )
  assert.deepEqual(meeting, [])
  assert.equal(
    systems.flatMap((system) =>
      marksIn(system, 'tuplet').filter(({ text }) => text === TUPLET_THREE),
    ).length,
    9,
  )
})

test("a second voice's quarter triplet has its bracket under the staff, and the first's stays over it", async () => {
  const [system = []] = await draw(
    written([['C5/q3 D5/q3 E5/q3 r/h | C4/q3 D4/q3 E4/q3 r/h'], ['r/w']], {
      instrument: 'piano',
    }),
  )
  const [upper] = staffLines(system).map(edgesOf)
  assert.ok(upper)
  const lines = marksIn(system, 'tuplet').filter(({ text }) => text === '')
  // Each bracket has two lines and then two legs, a space long, that turn to
  // the notes. The stem of the E ends seven spaces over the bottom line, and
  // that of middle C four and a half under it, with a space between each and
  // its bracket.
  assert.deepEqual(
    lines.map(({ y, height }) => [Math.round(y) - upper.bottom, height]),
    [
      ...[
        [-80, 1],
        [-80, 1],
        [-80, 10],
        [-80, 10],
      ],
      ...[
        [55, 1],
        [55, 1],
        [46, 10],
        [46, 10],
      ],
    ],
  )
})

test("a quarter triplet's bracket goes over its fingers, and a fermata over the bracket", async () => {
  const triplet = written([['E4/q3 F4/q3 G4/q3 r/h'], ['r/w']], {
    instrument: 'piano',
  })
  const score = fingered(triplet, UPPER, [['1'], ['2'], ['3']])
  const [system = []] = await draw(score)
  const [upper] = staffLines(system).map(edgesOf)
  assert.ok(upper)
  const fingers = marksIn(system, 'finger')
  // A number is half a space over the staff, or over the stem of the G.
  assert.deepEqual(
    fingers.map(({ y }) => upper.top - y),
    [5, 5, 10],
  )
  // The bracket's legs are a space long, and end half a space over the
  // highest finger's head.
  const { bracket } = tupletOf(system)
  assert.deepEqual(
    bracket.map(({ y, height }) => [upper.top - y, height]),
    [
      [35, 1],
      [35, 1],
      [35, 10],
      [35, 10],
    ],
  )
  const over = async (held: Score) => {
    const [drawn = []] = await draw(
      toggleFermata(held, [{ ...UPPER, event: 1 }]),
    )
    const [fermata] = marksIn(drawn, 'fermata')
    const [line] = tupletOf(drawn).bracket
    const [staff] = staffLines(drawn).map(edgesOf)
    assert.ok(fermata && line && staff)
    return {
      bracket: staff.top - line.y,
      fermata: staff.top - Math.round(fermata.y),
    }
  }
  // The number in the middle of the bracket rises nine over its line, and the
  // fermata stands half a space over that.
  assert.deepEqual(await over(score), { bracket: 35, fermata: 49 })
  // With no fingers the bracket is a space and a half over the staff.
  assert.deepEqual(await over(triplet), { bracket: 15, fermata: 29 })
})

test('fermatas on short notes in a row never touch, nor the number of their triplet', async () => {
  const triplet = written([['E4/e3 F4/e3 E4/e3 r/q r/h'], ['r/w']], {
    instrument: 'piano',
  })
  const [system = []] = await draw(
    toggleFermata(
      triplet,
      [0, 1, 2].map((event) => ({ ...UPPER, event })),
    ),
  )
  const [upper] = staffLines(system).map(edgesOf)
  const fermatas = marksIn(system, 'fermata')
  const [first, second] = fermatas
  assert.ok(upper && first && second)
  // The notes are as far apart as a fermata is wide, so side by side they
  // would touch.
  assert.ok(second.x - first.x < FERMATA_WIDTH + 2)
  // The first is over the beam, the second over the triplet's number, and the
  // third, which reaches over the number too, over the second.
  assert.deepEqual(
    fermatas.map(({ y }) => upper.top - Math.round(y)),
    [5, 29, 49],
  )
})

test('a fermata over a tied note stands over the tie', async () => {
  const held = async (note: string) => {
    const [system = []] = await draw(
      toggleFermata(written([[`${note} A5/q r/h`]]), [UPPER_FIRST]),
    )
    const [staff] = staffLines(system).map(edgesOf)
    const [fermata] = marksIn(system, 'fermata')
    assert.ok(staff && fermata)
    return staff.top - Math.round(fermata.y)
  }
  // The A stands a space over the staff, and its head half a space more. The
  // tie starts beside the head and rises over it, where a wide fermata meets
  // it.
  assert.equal(await held('A5/q'), 20)
  assert.equal(await held('A5/q~'), 28)
})

test("a guitar's fretting numbers for notes a second apart are parted, in one column", async () => {
  const chords = written([['E4+F4/h C4+D4+G4/h']], { instrument: 'guitar' })
  const score = fingered(chords, UPPER, [
    ['0', '1'],
    ['1', '2', '3'],
  ])
  const [system = []] = await draw(score)
  const [staff] = staffLines(system).map(edgesOf)
  assert.ok(staff)
  const numbers = marksIn(system, 'notehead').filter(({ text }) =>
    /^\d$/.test(text),
  )
  // How far the middle of each number is under the top line. The E is on the
  // top space and the F on the top line, a half space apart: the numbers are a
  // space apart about the middle of the two. The C and D are the same, and the
  // G over them is far enough away to have its number level with it.
  assert.deepEqual(
    numbers.map(({ text, y }) => [text, y - 4.5 - staff.top]),
    [
      ['0', 7.5],
      ['1', -2.5],
      ['1', 17.5],
      ['2', 7.5],
      ['3', -5],
    ],
  )
  const columns = new Set(numbers.map(({ x }) => Math.round(x)))
  assert.equal(columns.size, 2)
})

function at(staff: number, measure: number, event: number): EventRef {
  return { part: 0, staff, measure, voice: 0, event }
}

// A path's points, each as far right of `x` and as far under `y` as it is.
function pointsFrom(path: number[], x: number, y: number): number[][] {
  const points: number[][] = []
  for (let index = 0; index < path.length; index += 2) {
    points.push([
      Math.round(((path[index] ?? NaN) - x) * 10) / 10,
      Math.round(((path[index + 1] ?? NaN) - y) * 10) / 10,
    ])
  }
  return points
}

test("the pedal's line runs three spaces under a piano's lower staff, with a hook at each end and a notch where the foot lifts and goes down again", async () => {
  let score = written([['C5/w'], ['C3/q D3/q E3/q F3/q']], {
    instrument: 'piano',
  })
  score = togglePedal(score, at(1, 0, 0), at(1, 0, 1))
  score = togglePedal(score, at(1, 0, 2), at(1, 0, 3))
  const [system = []] = await draw(score)
  const [, lower] = staffLines(system).map(edgesOf)
  const [, first, , third, fourth] = marksIn(system, 'notehead')
  const [line, ...others] = marksIn(system, 'pedal')
  const lastBarline = barlines(system).at(-1)
  assert.ok(lower && first && third && fourth && line && lastBarline)
  assert.deepEqual(others, [])
  // The line starts at the left edge of the first note with a hook a space
  // high.
  assert.deepEqual(pointsFrom(line.path, first.x, lower.bottom).slice(0, 2), [
    [0, 20],
    [0, 30],
  ])
  const [, , lift, retake, again, end, up] = pointsFrom(
    line.path,
    third.x,
    lower.bottom,
  )
  // The notch is a space wide and a space high, with its point under the
  // middle of the third note's head, which is 12 wide. WebKit does not
  // round the width of a letter to whole units, and has the head 11.8 wide.
  assert.deepEqual(
    [lift, retake, again],
    engine === 'webkit'
      ? [
          [0.9, 30],
          [5.9, 20],
          [10.9, 30],
        ]
      : [
          [1, 30],
          [6, 20],
          [11, 30],
        ],
  )
  // It ends with a hook after the last note and before the barline, where
  // the last note ends.
  assert.deepEqual([end?.[1], up?.[1]], [30, 20])
  assert.equal(end?.[0], up?.[0])
  const right = (end?.[0] ?? NaN) + third.x
  assert.ok(right > fourth.x + HEAD_WIDTH && right < lastBarline.x)
})

const PIANO_LETTER = 'e520'

test('a hairpin from p to f runs between the staves of a piano, from after the p to the barline before the f', async () => {
  let score = written(
    [
      ['C5/q D5/q E5/q F5/q', 'G5/w'],
      ['C3/w', 'C3/w'],
    ],
    {
      instrument: 'piano',
    },
  )
  score = setDynamic(score, at(0, 0, 0), 'p')
  score = setDynamic(score, at(0, 1, 0), 'f')
  score = toggleHairpin(score, at(0, 0, 0), at(0, 0, 3), 'crescendo')
  const [system = []] = await draw(score)
  const [upper, lower] = staffLines(system).map(edgesOf)
  const [hairpin] = marksIn(system, 'hairpin')
  const piano = system.find(({ text }) => text === PIANO_LETTER)
  const forte = system.find(({ text }) => text === FORTE)
  const [, barline] = barlines(system)
  assert.ok(upper && lower && hairpin && piano && forte && barline)
  // Its point is five units after the ink of the p, which ends 15 after the
  // letter starts, on a line half a space over the one the letters stand on.
  // It opens to 1.15 spaces.
  assert.deepEqual(pointsFrom(hairpin.path, piano.x, piano.y).slice(0, 1), [
    [20, -5],
  ])
  const [, top, , bottom] = pointsFrom(hairpin.path, 0, piano.y)
  assert.deepEqual([top?.[1], bottom?.[1]], [-10.7, 0.8])
  assert.equal(top?.[0], bottom?.[0])
  const right = top?.[0] ?? NaN
  assert.ok(right > piano.x + 100 && right < barline.x && right < forte.x)
  // It is between the staves, nearer the upper one, whose notes it is for.
  assert.equal(Math.round(piano.y - 5 - upper.bottom), 23)
  assert.equal(Math.round(lower.top - (piano.y - 5)), 41)
})

// Where the hairpins of a system start and end, from the left edge of a note.
function hairpinEnds(system: Mark[], from: number): number[][] {
  return marksIn(system, 'hairpin').map(({ path }) => {
    const [left, right] = pointsFrom(path, from, 0)
    return [left?.[0] ?? NaN, right?.[0] ?? NaN]
  })
}

test('a dynamic inside a hairpin parts it, and one on its last note ends it', async () => {
  let score = written([['C5/q D5/q E5/q F5/q']])
  score = toggleHairpin(score, at(0, 0, 0), at(0, 0, 3), 'crescendo')
  const inside = setDynamic(score, at(0, 0, 2), 'mf')
  const [system = []] = await draw(inside)
  const heads = marksIn(system, 'notehead')
  const [first, , third] = heads
  const barline = barlines(system).at(-1)
  assert.ok(first && third && barline)
  const [before, after, ...others] = hairpinEnds(system, third.x)
  assert.deepEqual(others, [])
  // Half a space short of the ink of the letters, which starts a unit before
  // them and ends 32 after they start, and half a space past it.
  assert.equal(before?.[0], Math.round((first.x - third.x) * 10) / 10)
  assert.equal(before?.[1], -6)
  assert.equal(after?.[0], 37)
  assert.ok((after?.[1] ?? NaN) + third.x < barline.x)

  const [ended = []] = await draw(setDynamic(score, at(0, 0, 3), 'f'))
  const last = marksIn(ended, 'notehead').at(-1)
  assert.ok(last)
  const ends = hairpinEnds(ended, last.x)
  assert.equal(ends.length, 1)
  // The tail of the f starts six units before the letter.
  assert.equal(ends[0]?.[1], -11)
})

test('a hairpin that ends at the dynamic of the first note of a line is drawn on the line before alone', async () => {
  const measures = Array.from({ length: 8 }, () => 'C5/q D5/q E5/q F5/q')
  const plain = written([measures])
  const [, next = []] = await draw(plain, 700)
  const start = Number(numberOf(next)) - 1
  let score = setDynamic(plain, at(0, start, 0), 'f')
  score = toggleHairpin(
    score,
    at(0, start - 1, 0),
    at(0, start, 0),
    'crescendo',
  )
  const systems = await draw(score, 700)
  assert.deepEqual(
    systems.map((system) => marksIn(system, 'hairpin').length),
    [1, 0],
  )
})

test('a piano that a file gives a pedal on each staff at the same time has one line', async () => {
  const score = written([['C5/q D5/q E5/q F5/q'], ['C3/h G3/h']], {
    instrument: 'piano',
  })
  const both = structuredClone(score)
  eventAt(both, at(1, 0, 0)).pedalStart = true
  eventAt(both, at(1, 0, 1)).pedalEnd = true
  eventAt(both, at(0, 0, 1)).pedalStart = true
  eventAt(both, at(0, 0, 2)).pedalEnd = true
  const [system = []] = await draw(both)
  const [line, ...others] = marksIn(system, 'pedal')
  assert.deepEqual(others, [])
  // A hook at each end, and nothing between.
  assert.equal(line?.path.length, 8)
})

test('a long tempo name is clear of the tempo mark and of the ending over the next measure', async () => {
  const name = 'Moderato tranquillo e con tenerezza'
  let score = written([['C5/w', 'C5/w', 'C5/w', 'C5/w']])
  score = setMeasureMeta(score, 1, { tempo: 69, tempoWords: name })
  const after = setMeasureMeta(score, 2, { tempoWords: 'Allegro' })
  const ending = setMeasureMeta(score, 2, { ending: [1], repeatEnd: true })
  for (const next of [after, ending]) {
    const [system = []] = await draw(next, 1100)
    const start = system.findIndex(({ text }) => text === name)
    const close = system.slice(start).find(({ text }) => text === ')')
    const [, barline] = barlines(system)
    assert.ok(close && barline)
    assert.ok(close.box.right < barline.x)
  }
})

test('a hairpin and a pedal that cross a line break go on to the end of the line and from the start of the next', async () => {
  const upper = Array.from({ length: 8 }, () => 'C5/q D5/q E5/q F5/q')
  const lower = Array.from({ length: 8 }, () => 'C3/h G2/h')
  let score = written([upper, lower], { instrument: 'piano' })
  score = toggleHairpin(score, at(0, 0, 0), at(0, 7, 3), 'diminuendo')
  score = togglePedal(score, at(1, 0, 0), at(1, 7, 1))
  const [first = [], second = []] = await draw(score, 700)
  const drawn = (system: Mark[]) => {
    const [hairpin] = marksIn(system, 'hairpin')
    const [pedal] = marksIn(system, 'pedal')
    const [head] = marksIn(system, 'notehead')
    const [, bottom] = staffLines(system).map(edgesOf)
    const end = barlines(system).at(-1)
    assert.ok(hairpin && pedal && head && bottom && end)
    const [topLeft, topRight, bottomLeft, bottomRight] = pointsFrom(
      hairpin.path,
      head.x,
      0,
    )
    const line = pointsFrom(pedal.path, head.x, bottom.bottom)
    assert.ok((topRight?.[0] ?? NaN) + head.x <= end.x)
    assert.equal(topRight?.[0], line.at(-1)?.[0])
    return {
      // How far the hairpin is open at its left and at its right.
      open: [
        (bottomLeft?.[1] ?? NaN) - (topLeft?.[1] ?? NaN),
        (bottomRight?.[1] ?? NaN) - (topRight?.[1] ?? NaN),
      ],
      // Where it starts, from the left edge of the line's first note.
      from: topLeft?.[0],
      pedal: line.map(([x = NaN, y]) => [x > 100 ? 'end' : x, y]),
    }
  }
  // The diminuendo is still half a space open where the first line ends,
  // and the pedal's line has no hook there.
  assert.deepEqual(drawn(first), {
    open: [11.5, 5],
    from: 0,
    pedal: [
      [0, 20],
      [0, 30],
      ['end', 30],
    ],
  })
  // Both go on from where the notes of the next line start, 12 before its
  // first note, and end with it.
  assert.deepEqual(drawn(second), {
    open: [11.5, 0],
    from: -12,
    pedal: [
      [-12, 30],
      ['end', 30],
      ['end', 20],
    ],
  })
})

test('words that name a tempo stand with its number over the time signature, and "rit." in a row over them, over its first note', async () => {
  let score = written([['C5/w', 'C5/w', 'C5/w', 'C5/w']])
  score = setMeasureMeta(score, 0, { tempo: 72, tempoWords: 'Andante' })
  score = setMeasureMeta(score, 2, { tempoWords: 'rit.' })
  score = setMeasureMeta(score, 3, { tempoWords: 'Allegro' })
  const [system = []] = await draw(score)
  const start = system.findIndex(({ text }) => text === 'Andante')
  const [signature] = marksIn(system, 'timesignature')
  const heads = marksIn(system, 'notehead')
  const [staff] = staffLines(system).map(edgesOf)
  const named = system[start]
  assert.ok(named && signature && staff)
  assert.deepEqual(
    system.slice(start, start + 6).map(({ text }) => text),
    ['Andante', '(', QUARTER, '=', '72', ')'],
  )
  assert.equal(Math.round(named.x), Math.round(signature.x))
  const [slowing, ...others] = marksIn(system, 'tempo-words')
  assert.deepEqual(others, [])
  assert.equal(slowing?.text, 'rit.')
  assert.equal(slowing?.x, heads[2]?.x)
  // The words of a tempo are written 2.3 spaces over the staff, and "rit."
  // half a space clear of them.
  assert.deepEqual(
    [named.y, slowing?.y].map((y = NaN) => staff.top - Math.round(y)),
    [23, 52],
  )
  const faster = system.find(({ text }) => text === 'Allegro')
  // A single staff has no line at its start, so this is the third.
  const [, , barline] = barlines(system)
  assert.ok(faster && barline)
  assert.equal(faster.y, named.y)
  assert.ok(faster.x > barline.x && faster.x < (heads[3]?.x ?? NaN))
})

const SEGNO = 'e047'
const CODA = 'e048'

test('a segno and a coda sign start at the barline before their measure, and Fine, To Coda, and a jump end before the barline after theirs, where the Fine has the final barline', async () => {
  let score = written([['C5/w', 'C5/w', 'C5/w', 'C5/w', 'C5/w', 'C5/w']])
  score = setMeasureMeta(score, 1, { segno: true })
  score = setMeasureMeta(score, 2, { fine: true })
  score = setMeasureMeta(score, 3, { toCoda: true })
  score = setMeasureMeta(score, 4, { jump: 'dsAlCoda' })
  score = setMeasureMeta(score, 5, { coda: true })
  const [system = []] = await draw(score)
  const lines = barlines(system)
  const signs = system.filter(({ in: groups }) =>
    ['segno', 'coda', 'jump'].some((group) => groups.includes(group)),
  )
  const [segno, fine, toCoda, jump, coda] = signs
  assert.deepEqual(
    signs.map(({ text }) => text),
    [SEGNO, 'Fine', 'To Coda', 'D.S. al Coda', CODA],
  )
  // How far the sign or the words at a barline are from it: a sign starts
  // on it, and words end twelve units before it, or seven before the first
  // stroke of a final barline. The staff has no line at its start, so the
  // first barline is the one after the first measure. Firefox draws
  // “D.S. al Coda” two units narrower than it measures it for the app, so
  // there its end is two units further from the barline.
  const fromBarline = (line: number, x = NaN) =>
    Math.round(x - (lines[line]?.x ?? NaN)) + 0
  assert.deepEqual(
    [
      fromBarline(0, segno?.x),
      fromBarline(2, fine?.textEnd),
      fromBarline(3, toCoda?.textEnd),
      fromBarline(4, jump?.textEnd),
      fromBarline(4, coda?.x),
    ],
    [0, -7, -12, engine === 'firefox' ? -14 : -12, 0],
  )
  // All are written on one line, two and a half spaces over the staff, with
  // the foot of the coda sign clear of the clef.
  const [staff] = staffLines(system).map(edgesOf)
  assert.deepEqual(
    signs.map(({ y }) => (staff?.top ?? NaN) - Math.round(y)),
    [25, 25, 25, 25, 25],
  )
  assert.deepEqual(
    lines.map(({ strokes }) => strokes),
    ['thin', 'thin', 'thin thick', 'thin', 'thin', 'thin thick'],
  )
})

// Whether the ink of two marks is on one another, by more than the little
// their edges are rounded.
function meet(a: Mark, b: Mark): boolean {
  const least = 0.4
  return a.ink.some((one) =>
    b.ink.some(
      (other) =>
        one.left + least < other.right &&
        other.left + least < one.right &&
        one.top + least < other.bottom &&
        other.top + least < one.bottom,
    ),
  )
}

const NEW_MARKS = ['pedal', 'hairpin', 'jump', 'tempo-words', 'segno', 'coda']
// What frames the music and stands where no mark is put.
const FRAME = ['stave', 'stavebarline', 'clef', 'timesignature']

test('pedal, hairpin, tempo words, and jumps stand clear of each other and of fingers, a fermata, a slur, lyrics, dynamics, and the notes', async () => {
  let score = written(
    [
      ['(C5/q D5/q E5/q) G4/q', 'C5/q D5/q E5/q G4/q', 'C5/h E5/h', 'C5/w'],
      ['C3/h G3/h', 'C3/h G3/h', 'C3/w', 'C3/w'],
    ],
    { instrument: 'piano' },
  )
  score = fingered(score, UPPER, [['1'], ['2'], ['3'], ['1']])
  score = fingered(score, LOWER, [['5'], ['1']])
  score = toggleFermata(score, [at(0, 1, 3)])
  score = setLyric(score, at(0, 0, 0), 1, 'la')
  score = setLyric(score, at(0, 0, 1), 1, 'la')
  score = setDynamic(score, at(0, 0, 0), 'p')
  score = setDynamic(score, at(0, 1, 0), 'f')
  score = toggleHairpin(score, at(0, 0, 0), at(0, 0, 3), 'crescendo')
  score = toggleHairpin(score, at(1, 2, 0), at(1, 3, 0), 'diminuendo')
  score = togglePedal(score, at(1, 0, 0), at(1, 0, 1))
  score = togglePedal(score, at(1, 1, 0), at(1, 2, 0))
  score = setMeasureMeta(score, 0, { tempo: 72, tempoWords: 'Andante' })
  score = setMeasureMeta(score, 1, { segno: true })
  score = setMeasureMeta(score, 2, { toCoda: true, tempoWords: 'rit.' })
  score = setMeasureMeta(score, 3, { coda: true, jump: 'dsAlCoda' })
  const [system = []] = await draw(score)
  const isNew = ({ in: groups, text }: Mark) =>
    text === 'Andante' || NEW_MARKS.some((group) => groups.includes(group))
  const added = system.filter(isNew)
  assert.deepEqual(
    added.map(({ in: groups, text }) => text || groups.at(-1)),
    [
      'hairpin',
      'Andante',
      SEGNO,
      'rit.',
      'To Coda',
      CODA,
      'D.S. al Coda',
      'hairpin',
      'pedal',
    ],
  )
  const others = system.filter(
    (mark) =>
      !isNew(mark) &&
      !FRAME.some((group) => mark.in.includes(group)) &&
      // But for the brace and the lines that join the staves at their
      // start, which are in no group and have no text.
      (mark.in.length > 0 || mark.text !== ''),
  )
  const name = ({ in: groups, text }: Mark) => `${groups.join('/')} ${text}`
  const meeting = added.flatMap((mark, index) =>
    [...added.slice(index + 1), ...others]
      .filter((other) => meet(mark, other))
      .map((other) => `${name(mark)} on ${name(other)}`),
  )
  assert.deepEqual(meeting, [])
  // None of them is on a staff.
  const staves = staffLines(system).map(edgesOf)
  const onStaff = added.filter((mark) =>
    staves.some((staff) =>
      mark.ink.some(
        ({ top, bottom }) => top < staff.bottom && bottom > staff.top,
      ),
    ),
  )
  assert.deepEqual(onStaff.map(name), [])
})

test('a rest that is not printed is not drawn, and the note after it stands on its own beat', async () => {
  const score = written([['E5/q F5/q G5/q A5/q | r/h C4/h']])
  const unprinted = structuredClone(score)
  const rest = unprinted.parts[0]?.staves[0]?.measures[0]?.voices[1]?.events[0]
  assert.ok(rest)
  rest.hidden = true

  const halfRests = (system: Mark[]) =>
    system.filter(({ text }) => text === HALF_REST).length
  const [printed = []] = await draw(score)
  assert.equal(halfRests(printed), 1)
  const [system = []] = await draw(unprinted)
  assert.equal(halfRests(system), 0)
  // From the top down the heads are A, G, F, E, and the lower voice's C,
  // which is under the G of the third beat.
  const heads = marksIn(system, 'notehead').filter(({ text }) => isHead(text))
  const [, g5, , , c4] = heads.toSorted((a, b) => a.y - b.y)
  assert.equal(heads.length, 5)
  assert.ok(g5 && c4)
  assert.ok(Math.abs(g5.x - c4.x) < 2)
})

// The words drawn over the edge of the page, or over other words of theirs.
function wordsOutOfPlace(page: Page): Promise<string[]> {
  return page.locator('.systems svg').evaluateAll((systems) =>
    systems.flatMap((svg) => {
      const page = svg.getBoundingClientRect()
      const words = [...svg.querySelectorAll('text')]
        .filter((text) => /[a-z]{2}/.test(text.textContent))
        .map((text) => ({
          words: text.textContent,
          box: text.getBoundingClientRect(),
        }))
      return words.flatMap(({ words: own, box }, index) => {
        const isOut = box.left < page.left || box.right > page.right
        const isOver = words.some(
          (other, at) =>
            at !== index &&
            Math.abs(other.box.bottom - box.bottom) < 2 &&
            other.box.left < box.right &&
            box.left < other.box.right,
        )
        return isOut || isOver ? [own] : []
      })
    }),
  )
}

// Every second width from 300 to 480 pixels at which words of a score are
// out of place, each with those words.
async function narrowWidthsWithWordsOutOfPlace(
  score: Score,
): Promise<string[]> {
  const page = await openDrawn(score, 300)
  const found: string[] = []
  for (let width = 300; width <= 480; width += 2) {
    await page.setViewportSize({ width, height: 10_000 })
    // The score is drawn again once its new width is seen.
    await page.waitForFunction(() => {
      const root = document.querySelector('.systems')
      const systems = [...document.querySelectorAll('.system')]
      return systems.every(
        (system) =>
          Number(system.querySelector('svg')?.getAttribute('width')) ===
          root?.clientWidth,
      )
    })
    const words = await wordsOutOfPlace(page)
    if (words.length > 0) found.push(`${width}: ${words.join(', ')}`)
  }
  await page.context().close()
  return found
}

test('the words of a chord sheet stay on the page and clear of each other at every second width from 300 to 480 pixels, strummed and over rests, with one chord to a measure and with two', async () => {
  const sheet = [
    'Harbour',
    'Key: E',
    '',
    'E',
    'Ran down to the harbour and there I saw her sail',
    '| B                      A          |',
    'Ran down to the hillside, waved her there',
  ]
  const overRests = importGuitarText(sheet.join('\n'), 'sheet', chordTones)
  const strummed = await readFile(
    new URL('../../../../fixtures/strummed/harbour.gakufu', import.meta.url),
    'utf8',
  )
  for (const score of [scoreFromFile(strummed, 'sheet'), overRests.score]) {
    assert.equal(score.measures.length, 2)
    assert.deepEqual(await narrowWidthsWithWordsOutOfPlace(score), [])
  }
})

test('the names of two chords over one measure of rests stand clear of each other at every second width from 300 to 480 pixels', async () => {
  const sheet = ['| Emaj7 F#sus4 |', '| Dbmaj9 Gbmaj7#11 |']
  const { score } = importGuitarText(sheet.join('\n'), 'sheet', chordTones)
  assert.equal(score.measures.length, 2)
  assert.deepEqual(await narrowWidthsWithWordsOutOfPlace(score), [])
})

test('ten words under one note stand in rows inside the page of a phone, over the next verse', async () => {
  let score = setKey(written([['C4/w']]), 0, { fifths: 4, mode: 'major' })
  const words = 'Met her on the mountain and there I took her'
  score = setLyric(score, at(0, 0, 0), 1, words)
  score = setLyric(score, at(0, 0, 0), 2, 'again')
  for (const width of [390, 320]) {
    const page = await openDrawn(score, width)
    const rows = await page.locator('.systems svg text').evaluateAll((texts) =>
      texts
        .filter((text) => /[a-z]{2}/.test(text.textContent))
        .map((text) => ({
          words: text.textContent,
          bottom: text.getBoundingClientRect().bottom,
        })),
    )
    const top = rows[0]?.bottom ?? NaN
    assert.deepEqual(
      rows.map((row) => row.words),
      ['Met her on the', 'mountain and', 'there I took', 'her', 'again'],
    )
    assert.deepEqual(
      rows.map(({ bottom }) => Math.round(bottom - top)),
      [0, 18, 36, 54, 72],
    )
    assert.deepEqual(await wordsOutOfPlace(page), [])
    await page.context().close()
  }
})

test('the words of a measure before a change of key on a phone end before the warning of it', async () => {
  const words = 'Met her on the mountain and there I took her'
  let score = written([['C4/w', 'C4/w']], { fifths: 4 })
  score = setLyric(score, at(0, 0, 0), 1, words)
  score = setKey(score, 1, { fifths: -5, mode: 'major' })
  const [first = []] = await draw(score, 390)
  const sung = first.filter(({ text }) => /[a-z]{2}/.test(text))
  const warning = marksIn(first, 'warning')
  // Rows of 12 letters: those of 15 would fit the line without the warning.
  assert.deepEqual(
    sung.map(({ text }) => text),
    ['Met her on', 'the mountain', 'and there I', 'took her'],
  )
  assert.equal(warning.filter(({ text }) => text === FLAT).length, 5)
  const end = Math.max(...sung.map(({ box }) => box.right))
  assert.ok(end < Math.min(...warning.map(({ box }) => box.left)))
})

const QUARTER_TICKS = 6720
const OTTAVA = 'e510'

// A stretch of a staff from a quarter of one measure up to a quarter of
// another.
function quarters(from: [number, number], to: [number, number]) {
  const time = ([measure, quarter]: [number, number]) => ({
    measure,
    tick: quarter * QUARTER_TICKS,
  })
  return { from: time(from), to: time(to) }
}

// An octave line as it is drawn on a system: its number, its dashed line,
// and its hook where it has one.
function octaveLineOf(system: Mark[], kind: string) {
  const [number, line, hook, ...others] = marksIn(system, `octave-line-${kind}`)
  assert.deepEqual(others, [])
  return { number, line, hook }
}

const UPPER_STAFF = { part: 0, staff: 0 }
const LOWER_STAFF = { part: 0, staff: 1 }

// The lengths of a line's dashes and gaps, to a tenth.
function dashesOf(mark: Mark): number[] {
  return mark.dashes
    .split(',')
    .map((length) => Math.round(Number(length) * 10) / 10)
}

// Where the app takes the left edge of a notehead to be, from where it is:
// 6 left of the head's middle, for a head 12 wide. WebKit does not round the
// width of a letter to whole units, and has the head 11.8 wide, so there the
// app's edge is 0.1 left of the head's own.
const HEAD_EDGE = engine === 'webkit' ? -0.1 : 0

// How far right of a notehead's left edge something starts, to a tenth.
function rightOfEdge(x: number, head: Mark): number {
  return Math.round((x - head.x) * 10) / 10
}

test('an 8va over four notes writes them an octave lower, under a plain 8 and a dashed line that ends with a hook down a space before the barline', async () => {
  const score = toggleOctaveLine(
    written([['C6/q D6/q E6/q G6/q', 'C5/w']]),
    UPPER_STAFF,
    quarters([0, 0], [1, 0]),
    '8va',
  )
  const [system = []] = await draw(score)
  const heads = marksIn(system, 'notehead')
  // The four notes stand where C5, D5, E5, and G5 do, as the C5 after them
  // does: in half spaces under the top line.
  assert.deepEqual(
    heads.map((head) => placeOf(system, head)),
    [3, 2, 1, -1, 3],
  )
  const [staff] = staffLines(system).map(edgesOf)
  const { number, line, hook } = octaveLineOf(system, '8va')
  const [first] = heads
  const [barline] = barlines(system)
  assert.ok(staff && number && line && hook && first && barline)
  // The line runs 2.3 spaces over the staff: the number, 16 units high, hangs
  // from it at the left edge of the first note, 0.7 of a space clear of the
  // staff, and the line is over the G, which reaches a space up.
  assert.deepEqual(
    [number.text, rightOfEdge(number.x, first), number.y - staff.top],
    [OTTAVA, HEAD_EDGE, -8],
  )
  // The line starts 0.3 of a space after the number.
  assert.deepEqual(
    pointsFrom(line.path, number.textEnd, staff.top)[0],
    [3, -23],
  )
  // It ends a space before the barline, with a hook a space long toward
  // the staff, and only the line is dashed.
  assert.deepEqual(pointsFrom(line.path, barline.x, staff.top)[1], [-10, -23])
  assert.deepEqual(pointsFrom(hook.path, barline.x, staff.top), [
    [-10, -23],
    [-10, -13],
  ])
  assert.deepEqual(dashesOf(line), [6.6, 6.6])
  assert.equal(hook.dashes, '')
})

test('an 8vb under a left hand writes it an octave higher, over an 8 that stands on a dashed line under the staff with a hook up at its end', async () => {
  const piano = written([['C5/w'], ['B0/q D1/q F1/q A1/q']], {
    instrument: 'piano',
  })
  const loco = marksIn((await draw(piano))[0] ?? [], 'notehead').slice(1)
  const score = toggleOctaveLine(
    piano,
    LOWER_STAFF,
    quarters([0, 0], [0, 4]),
    '8vb',
  )
  const [system = []] = await draw(score)
  const heads = marksIn(system, 'notehead').slice(1)
  // B0, D1, F1, and A1 need six, five, four, and three ledger lines under
  // the bass staff, whose bottom line is 8 half spaces under its top one.
  // Under the line they stand where B1, D2, F2, and A2 do.
  assert.deepEqual(
    loco.map((head) => placeOf(system, head, 1)),
    [20, 18, 16, 14],
  )
  assert.deepEqual(
    heads.map((head) => placeOf(system, head, 1)),
    [13, 11, 9, 7],
  )
  const [, lower] = staffLines(system).map(edgesOf)
  const { number, line, hook } = octaveLineOf(system, '8vb')
  const [first] = heads
  const last = heads.at(-1)
  const lastBarline = barlines(system).at(-1)
  assert.ok(lower && number && line && hook && first && last && lastBarline)
  // The line runs five and a half spaces under the staff: the B hangs two and
  // a half spaces under it and reaches 31 units, then 0.7 of a space clear,
  // and the number, 17 units high, which stands on the line.
  assert.deepEqual(
    [number.text, rightOfEdge(number.x, first), number.y - lower.bottom],
    [OTTAVA, HEAD_EDGE, 55],
  )
  assert.deepEqual(
    pointsFrom(line.path, number.textEnd, lower.bottom)[0],
    [3, 55],
  )
  const [right = NaN] = hook.path
  assert.equal(right, line.path[2])
  assert.deepEqual(pointsFrom(hook.path, right, lower.bottom), [
    [0, 55],
    [0, 45],
  ])
  assert.ok(right > last.x + HEAD_WIDTH && right < lastBarline.x)
  assert.deepEqual(dashesOf(line), [6.6, 6.6])
})

test('an octave line that crosses a line break runs to the end of the line with no hook, and starts the next with its number again', async () => {
  const bar = 'C6/q D6/q E6/q G6/q'
  const score = toggleOctaveLine(
    written([Array.from({ length: 12 }, () => bar)]),
    UPPER_STAFF,
    quarters([1, 1], [10, 0]),
    '8va',
  )
  const [first = [], second = [], third = []] = await draw(score, 700)
  assert.deepEqual([numberOf(second), numberOf(third)], ['6', '11'])
  const before = octaveLineOf(first, '8va')
  const after = octaveLineOf(second, '8va')
  assert.deepEqual(marksIn(third, 'octave-line-8va'), [])
  // On the first line it starts at the second note of the second measure
  // and runs to the last barline.
  const sixth = marksIn(first, 'notehead')[5]
  const lastBarline = barlines(first).at(-1)
  assert.ok(before.number && before.line && sixth && lastBarline)
  assert.equal(rightOfEdge(before.number.x, sixth), HEAD_EDGE)
  assert.equal(before.line.path[2], lastBarline.x)
  assert.equal(before.hook, undefined)
  // On the second it starts where the notes do, after the clef and before
  // the first note, with the same plain 8, and ends with its hook a space
  // before the barline of the tenth measure, the last of that line.
  const [clef] = marksIn(second, 'clef')
  const [note] = marksIn(second, 'notehead')
  const end = barlines(second).at(-1)
  assert.ok(after.number && after.line && after.hook && clef && note && end)
  assert.equal(after.number.text, OTTAVA)
  assert.ok(after.number.x > clef.x && after.number.x < note.x)
  assert.deepEqual(pointsFrom(after.hook.path, end.x, after.line.y), [
    [-10, 0],
    [-10, 10],
  ])
  // The notes under it are an octave lower on both lines, and those before
  // and after it are not: in half spaces under the top line.
  const places = (system: Mark[]) =>
    marksIn(system, 'notehead').map((head) => placeOf(system, head))
  assert.deepEqual(places(first).slice(0, 8), [-4, -5, -6, -8, -4, 2, 1, -1])
  assert.deepEqual(places(second).slice(0, 4), [3, 2, 1, -1])
  assert.deepEqual(places(third).slice(0, 4), [-4, -5, -6, -8])
})

test('octave lines over and under a piano stand clear of a slur, fingers, a fermata, a triplet, a hairpin, the pedal, a chord symbol, tempo words, and lyrics', async () => {
  let score = written(
    [
      ['(C6/e3 D6/e3 E6/e3) F6/q G6/q A6/q', 'C5/w'],
      ['B0/q D1/q F1/q B0/q', 'C3/w'],
    ],
    { instrument: 'piano' },
  )
  score = fingered(score, UPPER, [['1'], ['2'], ['3'], ['1'], ['2'], ['3']])
  score = fingered(score, LOWER, [['5'], ['3'], ['2'], ['5']])
  score = toggleFermata(score, [at(0, 0, 5)])
  score = toggleHairpin(score, at(0, 0, 0), at(0, 0, 3), 'crescendo')
  score = togglePedal(score, at(1, 0, 0), at(1, 0, 3))
  score = setChordSymbol(score, at(0, 0, 3), 'C')
  score = setLyric(score, at(0, 0, 3), 1, 'la')
  score = setMeasureMeta(score, 0, { tempo: 72, tempoWords: 'Andante' })
  score = toggleOctaveLine(score, UPPER_STAFF, quarters([0, 0], [1, 0]), '8va')
  score = toggleOctaveLine(score, LOWER_STAFF, quarters([0, 0], [1, 0]), '8vb')
  const [system = []] = await draw(score)
  const texts = system.map(({ text }) => text)
  for (const text of ['C', 'la', 'Andante']) assert.ok(texts.includes(text))
  const isLine = (mark: Mark) =>
    mark.in.some((group) => group.startsWith('octave-line'))
  const lines = system.filter(isLine)
  const others = system.filter(
    (mark) =>
      !isLine(mark) &&
      !FRAME.some((group) => mark.in.includes(group)) &&
      (mark.in.length > 0 || mark.text !== ''),
  )
  const kinds = new Set(others.map((mark) => mark.in[0]))
  for (const kind of [
    'slur',
    'finger',
    'fermata',
    'tuplet',
    'hairpin',
    'pedal',
  ])
    assert.ok(kinds.has(kind), kind)
  const name = ({ in: groups, text }: Mark) => `${groups.join('/')} ${text}`
  const meeting = lines.flatMap((mark) =>
    others
      .filter((other) => meet(mark, other))
      .map((other) => `${name(mark)} on ${name(other)}`),
  )
  assert.deepEqual(meeting, [])
  const [upper, lower] = staffLines(system).map(edgesOf)
  const over = octaveLineOf(system, '8va')
  const under = octaveLineOf(system, '8vb')
  const [pedal] = marksIn(system, 'pedal')
  const [fermata] = marksIn(system, 'fermata')
  assert.ok(upper && lower && over.line && under.line && pedal && fermata)
  // The upper line is over the fermata, and the lower one between the
  // notes and the pedal, whose hooks end half a space under it.
  assert.ok(over.line.y < fermata.y - FERMATA_HEIGHT)
  assert.ok(under.line.y > lower.bottom)
  assert.equal(pedal.y - under.line.y, 6)
})

test('under an octave clef a line adds to the clef: a soprano recorder’s notes under an 8va are written two octaves under their sound', async () => {
  const soprano = setClef(
    written([['C6/q D6/q E6/q G6/q']]),
    { ...UPPER_STAFF, measure: 0 },
    'treble8va',
  )
  const places = (system: Mark[]) =>
    marksIn(system, 'notehead').map((head) => placeOf(system, head))
  const clefs = (system: Mark[]) =>
    marksIn(system, 'clef').map(({ text }) => text)
  const [plain = []] = await draw(soprano)
  // The clef with an 8 over it writes C6 where a plain treble clef has C5,
  // in the third space, which is 3 half spaces under the top line.
  assert.deepEqual([clefs(plain), places(plain)], [[G_CLEF_8VA], [3, 2, 1, -1]])
  const lined = toggleOctaveLine(
    soprano,
    UPPER_STAFF,
    quarters([0, 0], [0, 4]),
    '8va',
  )
  const [system = []] = await draw(lined)
  // Under the line it is written another octave lower, where a plain
  // treble clef has middle C, on the first ledger line under the staff.
  assert.deepEqual(
    [clefs(system), places(system)],
    [[G_CLEF_8VA], [10, 9, 8, 6]],
  )
  const { number, line, hook } = octaveLineOf(system, '8va')
  assert.ok(number && line && hook)
  assert.equal(number.text, OTTAVA)
})

test('an 8va is drawn over a note whose words are set in rows to fit a phone, and moves the note once', async () => {
  const words = 'Met her on the mountain and there I took her'
  const score = toggleOctaveLine(
    setLyric(written([['C6/w', 'C6/w']], { fifths: 4 }), at(0, 0, 0), 1, words),
    UPPER_STAFF,
    quarters([0, 0], [1, 0]),
    '8va',
  )
  const systems = await draw(score, 390)
  const [first = []] = systems
  assert.equal(octaveLineOf(first, '8va').number?.text, OTTAVA)
  // Under the line C6 stands where C5 does, and after it where it sounds.
  assert.deepEqual(
    systems.flatMap((system) =>
      marksIn(system, 'notehead')
        // Each has a natural beside it, drawn in the notehead's group.
        .filter(({ text }) => isHead(text))
        .map((head) => placeOf(system, head)),
    ),
    [3, -4],
  )
})

test('an octave line made longer over a line break loses its hook on the line it leaves, and made shorter has it there again', async () => {
  const bar = 'C6/q D6/q E6/q G6/q'
  const score = toggleOctaveLine(
    written([Array.from({ length: 12 }, () => bar)]),
    UPPER_STAFF,
    quarters([0, 0], [5, 0]),
    '8va',
  )
  // Three lines of music: measures 1 to 5, 6 to 10, and 11 and 12.
  const page = await openDrawn(score, 700)
  // What each line of music has of the octave line: nothing, its number and
  // dashes, or those with the hook that ends it.
  const drawn = async () => {
    const parts: string[] = []
    for (const svg of await page.locator('.systems svg').all()) {
      const marks = marksIn(await svg.evaluate(readMarks), 'octave-line-8va')
      parts.push(['none', '', 'open', 'hooked'][marks.length] ?? '')
    }
    return parts
  }
  const typed = async (keys: string[], line: string) => {
    for (const key of [...keys, ':']) await page.keyboard.press(key)
    await page.keyboard.type(line)
    await page.keyboard.press('Enter')
    await page.locator('.find-line').waitFor({ state: 'detached' })
  }
  assert.deepEqual(await drawn(), ['hooked', 'none', 'none'])
  // The first six measures selected, the line goes on into the sixth.
  await typed(['e', 'm', '}', '}', '}', '}', '}'], '8va')
  assert.deepEqual(await drawn(), ['open', 'hooked', 'none'])
  // The sixth measure alone comes out from under it.
  await typed(['Escape', '^', ']', ']', ']', ']', ']', 'm'], '8va')
  assert.deepEqual(await drawn(), ['hooked', 'none', 'none'])
  await page.context().close()
})

test('an 8va runs as near its notes as their slurs and fingers let it, by quarters and by beamed eighths', async () => {
  const quarters4 = ['C6', 'D6', 'E6', 'F6'].map((name) => `${name}/q`)
  const eighths = ['C6', 'D6', 'E6', 'F6', 'G6', 'F6', 'E6', 'D6'].map(
    (name) => `${name}/e`,
  )
  // How many spaces over the staff the line runs over these notes of a
  // piano's right hand.
  const heightOver = async (
    notes: string[],
    isSlurred: boolean,
    fingers: boolean,
  ) => {
    const tokens = isSlurred
      ? notes.map((note, index) =>
          index === 0
            ? `(${note}`
            : index === notes.length - 1
              ? `${note})`
              : note,
        )
      : notes
    const piano = written([[tokens.join(' ')], ['r/w']], {
      instrument: 'piano',
    })
    const fingeredOrNot = fingers
      ? fingered(
          piano,
          UPPER,
          notes.map((_, index) => [String((index % 5) + 1)]),
        )
      : piano
    const score = toggleOctaveLine(
      fingeredOrNot,
      UPPER_STAFF,
      quarters([0, 0], [1, 0]),
      '8va',
    )
    const [system = []] = await draw(score)
    const [staff] = staffLines(system).map(edgesOf)
    const { line } = octaveLineOf(system, '8va')
    assert.ok(staff && line)
    return Math.round(staff.top - line.y) / 10
  }
  const heights: Record<string, number> = {}
  for (const [name, notes] of [
    ['quarters', quarters4],
    ['eighths', eighths],
  ] as const) {
    heights[`${name}, plain`] = await heightOver(notes, false, false)
    heights[`${name}, slurred`] = await heightOver(notes, true, false)
    heights[`${name}, fingered`] = await heightOver(notes, false, true)
    heights[`${name}, slurred and fingered`] = await heightOver(
      notes,
      true,
      true,
    )
  }
  // The number hangs 1.6 spaces from the line, over the first note, and is 0.7
  // of a space clear of the staff, or of that note's finger, which is half a
  // space over the staff and 0.9 high. The other notes, their fingers, and the
  // slur are under the line itself, which is as far from them or farther.
  assert.deepEqual(heights, {
    'quarters, plain': 2.3,
    'quarters, slurred': 2.3,
    'quarters, fingered': 3.7,
    'quarters, slurred and fingered': 3.7,
    'eighths, plain': 2.3,
    'eighths, slurred': 2.3,
    'eighths, fingered': 3.7,
    'eighths, slurred and fingered': 3.7,
  })
})

test('an 8vb runs as near the notes under it as it would alone, whatever stands lower elsewhere on its line of music', async () => {
  const low = 'B0/q D1/q F1/q A1/q'
  const heightUnder = async (later: string) => {
    const piano = written(
      [
        ['C5/w', 'C5/w', 'C5/w', 'C5/w'],
        [low, 'C3/q C3/q C3/q C3/q', 'C3/q C3/q C3/q C3/q', later],
      ],
      { instrument: 'piano' },
    )
    const score = toggleOctaveLine(
      piano,
      LOWER_STAFF,
      quarters([0, 0], [1, 0]),
      '8vb',
    )
    const [system = []] = await draw(score)
    const [, lower] = staffLines(system).map(edgesOf)
    const { line } = octaveLineOf(system, '8vb')
    assert.ok(lower && line)
    return (line.y - lower.bottom) / 10
  }
  // The B is written two and a half spaces under the staff and reaches 31
  // units, and an A0 with no line of its own six and a half spaces.
  assert.equal(await heightUnder('C3/q C3/q C3/q C3/q'), 5.5)
  assert.equal(await heightUnder('A0/q C3/q C3/q C3/q'), 5.5)
})

test('an octave line over the last note of a second voice that ends early runs up to the next printed note, not to the time left unprinted', async () => {
  // The second voice rests, has its A on the second beat, and prints
  // nothing after it; the first holds a C under it and has a D on the
  // fourth beat.
  const score = written([['C5/h. D5/q | r/q A6/q r/h']])
  const unprinted = score.parts[0]?.staves[0]?.measures[0]?.voices[1]?.events[2]
  assert.ok(unprinted)
  unprinted.hidden = true
  const lined = toggleOctaveLine(
    score,
    UPPER_STAFF,
    quarters([0, 1], [0, 2]),
    '8va',
  )
  const [system = []] = await draw(lined)
  const { hook } = octaveLineOf(system, '8va')
  // From the left the heads are the C, the A, and the D.
  const d = marksIn(system, 'notehead')
    .filter(({ text }) => isHead(text))
    .toSorted((a, b) => a.x - b.x)
    .at(-1)
  assert.ok(hook && d)
  // The hook is a space before the D.
  assert.equal(hook.path[0], d.x - 10)
})

// The marks of the small notes before a note: VexFlow draws them inside the
// group of the note's own heads.
function smallNotes(system: Mark[]): Mark[] {
  return system.filter(
    (mark) => mark.in.filter((kind) => kind === 'stavenote').length === 2,
  )
}

test('a small note before a note is small, left of it with its accidental, its stem up, with its stroke and its slur', async () => {
  const score = setGraceNotes(written([['C5/q E5/q G5/h']]), at(0, 0, 1), {
    pitches: [{ step: 'D', alter: 1, octave: 5 }],
    slashed: true,
    slurred: true,
  })
  const [system = []] = await draw(score)
  const small = smallNotes(system)
  const [, note] = headsOn(system, 'e0a4', staffLines(system)[0] ?? []).filter(
    (mark) => !small.includes(mark),
  )
  const [head] = small.filter(({ text }) => text === 'e0a4')
  const [sharp] = small.filter(({ text }) => text === 'e262')
  const [flag] = small.filter(({ text }) => text === 'e240')
  const [stem] = small.filter(({ in: kinds }) => kinds.at(-1) === 'stem')
  assert.ok(note && head && sharp && flag && stem)
  // Two thirds of a note's size, on the space between C and E.
  assert.deepEqual([note.size, head.size, sharp.size], [30, 20, 20])
  assert.deepEqual([note.y, head.y], [35, 40])
  assert.ok(sharp.x < head.x && head.box.right < note.x)
  const [, bottom = 0, , top = 0] = stem.path
  assert.deepEqual([bottom, Math.round(top)], [40, 20])
  // The stroke crosses the stem from the lower left to the upper right.
  const [stroke] = system.filter(
    ({ in: kinds, path }) =>
      kinds.join() === 'stavenote,notehead' && path.length === 4,
  )
  assert.ok(stroke)
  const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = stroke.path
  const stemX = stem.path[0] ?? 0
  assert.ok(x1 < stemX && stemX < x2 && y1 > y2)
  // The slur starts under the small note and ends under the note.
  const [slur] = marksIn(system, 'stavetie')
  assert.ok(slur)
  const ends = [slur.path[0] ?? 0, slur.path[4] ?? 0].toSorted((a, b) => a - b)
  assert.ok(ends[0] === head.x && (ends[1] ?? 0) > note.x)
  assert.ok(slur.box.top > head.y)
})

test('several small notes before a note share a beam, and one in a lower voice has its stem down', async () => {
  const pair = setGraceNotes(written([['C5/q E5/q G5/h']]), at(0, 0, 1), {
    pitches: [
      { step: 'C', alter: 0, octave: 5 },
      { step: 'D', alter: 0, octave: 5 },
    ],
  })
  const [beamed = []] = await draw(pair)
  const heads = smallNotes(beamed).filter(({ text }) => text === 'e0a4')
  assert.deepEqual(
    heads.map(({ y, size }) => [y, size]),
    [
      [45, 20],
      [40, 20],
    ],
  )
  assert.equal(
    smallNotes(beamed).filter(({ text }) => text === 'e240').length,
    0,
  )
  // Two beams, as sixteenths have, inside the note's own group.
  const beams = beamed.filter(
    ({ in: kinds }) => kinds.join() === 'stavenote,notehead,beam',
  )
  assert.equal(beams.length, 2)
  const lower = setGraceNotes(
    written([['C5/h G5/h | E4/h G4/h']]),
    { ...at(0, 0, 1), voice: 1 },
    { pitches: [{ step: 'F', alter: 0, octave: 4 }] },
  )
  const [voices = []] = await draw(lower)
  const [stem] = smallNotes(voices).filter(
    ({ in: kinds }) => kinds.at(-1) === 'stem',
  )
  const [, from = 0, , to = 0] = stem?.path ?? []
  assert.ok(to > from)
})

test('a small note before a guitar’s note is a small fret on the tablature, on the string of its note', async () => {
  const score = setGraceNotes(
    written([['E4/q G4/q B3/h']], { instrument: 'guitar' }),
    at(0, 0, 1),
    { pitches: [{ step: 'F', alter: 1, octave: 4 }], slashed: true },
  )
  const [system = []] = await draw(showing(score, { showTab: true }))
  const frets = marksIn(system, 'tabnote').filter(({ text }) => text)
  const [open, third, small] = frets
  assert.ok(open && third && small)
  assert.deepEqual([open.text, third.text, small.text], ['0', '3', '2'])
  // It is drawn inside its note, two thirds of a fret's size, on the same
  // string and to the left.
  assert.deepEqual(small.in, ['tabnote', 'tabnote'])
  assert.deepEqual([third.size, Math.round(small.size * 100) / 100], [11, 7.33])
  assert.ok(Math.abs(small.y - third.y) < 2)
  assert.ok(open.x < small.x && small.x < third.x)
})

// What is drawn once a mark is typed on the line at an event of a score that
// was drawn without it, which keeps what it can of that drawing.
async function drawnAfterTyping(
  score: Score,
  eventsOn: number,
  line: string,
): Promise<Mark[][]> {
  const page = await openDrawn(score, 1200)
  await page.keyboard.press('e')
  for (let moved = 0; moved < eventsOn; moved += 1) {
    await page.keyboard.press('l')
  }
  await page.keyboard.press(':')
  await page.keyboard.type(line)
  await page.keyboard.press('Enter')
  const systems: Mark[][] = []
  for (const svg of await page.locator('.systems svg').all()) {
    systems.push(await svg.evaluate(readMarks))
  }
  await page.context().close()
  return systems
}

test('small notes typed before a note of a drawn score are drawn as a fresh drawing has them', async () => {
  const score = written([['C5/q E5/q G5/h', 'C5/w']])
  const graced = setGraceNotes(score, at(0, 0, 1), {
    pitches: [{ step: 'D', alter: 1, octave: 5 }],
    slashed: true,
    slurred: true,
  })
  const kept = await drawnAfterTyping(score, 1, 'grace d# slur')
  assert.equal(smallNotes(kept[0] ?? []).length, 4)
  assert.deepEqual(kept, await draw(graced))
})

// One mark of a kind the staff's own stack draws, with what it is made of.
function stacked(system: Mark[], kind: string): Mark[] {
  return system.filter(({ in: kinds }) => kinds.at(-1) === kind)
}

test('an ornament is over its note and the staff, its accidental over it, and a trill’s wavy line runs to the next note', async () => {
  const marked = setOrnament(
    setOrnament(written([['C5/h E5/q G5/q']]), [at(0, 0, 0)], {
      kind: 'trill',
      alter: -1,
      line: true,
    }),
    [at(0, 0, 2)],
    { kind: 'mordent' },
  )
  const [system = []] = await draw(marked)
  const [top = 0] = staffLines(system)[0] ?? []
  const heads = headsOn(system, 'e0a4', staffLines(system)[0] ?? [])
  const [half] = headsOn(system, 'e0a3', staffLines(system)[0] ?? [])
  const [quarter, last] = heads
  const [trill, waves, mordent] = stacked(system, 'ornament')
  const [flat] = stacked(system, 'ornamentSign')
  assert.ok(half && quarter && last && trill && waves && mordent && flat)
  assert.deepEqual(
    [trill.text, mordent.text, flat.text],
    ['e566', 'e56d', 'e260'],
  )
  // Each is over the middle of its note's head, to within the pixel or two
  // that its ink is off the middle of its width, and clear of the staff.
  const middle = ({ box }: Mark) => (box.left + box.right) / 2
  const isOver = (mark: Mark, head: Mark) =>
    Math.abs(middle(mark) - middle(head)) <= 2
  assert.ok(isOver(trill, half) && isOver(flat, half) && isOver(mordent, last))
  // The staff's top line is drawn from 47 to 48. The trill is written half
  // a space over it, its flat over its letters, and the mordent half a
  // space over its note's head, a quarter space higher for its stroke.
  assert.equal(top, 47.5)
  assert.deepEqual([trill.y, mordent.y], [42, 29.5])
  assert.ok(flat.y < trill.y - 15 && flat.y > trill.y - 30)
  // The line is waves of one sign, from the letters to before the next note.
  assert.match(waves.text, /^(eaa4)+$/)
  assert.ok(waves.box.left > trill.box.right)
  assert.ok(waves.box.right < quarter.box.left)
  assert.ok(waves.box.right > quarter.box.left - 30)
  assert.equal(waves.y, 39)
})

test('an ornament typed on a note of a drawn score is drawn as a fresh drawing has it', async () => {
  const score = written([['C5/h E5/q G5/q', 'C5/w']])
  const trilled = setOrnament(score, [at(0, 0, 0)], { kind: 'trill' })
  const kept = await drawnAfterTyping(score, 0, 'trill')
  assert.equal(stacked(kept[0] ?? [], 'ornament').length, 1)
  assert.deepEqual(kept, await draw(trilled))
  const lined = await drawnAfterTyping(trilled, 0, 'wavy')
  assert.equal(stacked(lined[0] ?? [], 'ornament').length, 2)
  assert.deepEqual(
    lined,
    await draw(
      setOrnament(score, [at(0, 0, 0)], { kind: 'trill', line: true }),
    ),
  )
})

const FIGURED = [['C5/q E5/q G5/q A4/q', 'C5/h E5/h', 'C5/w']]

test('an arpeggio sign is before its note with its arrow at the bottom, a tremolo’s strokes are across the stem or between two notes, and a glissando runs from one head to the next', async () => {
  const first = (event: number) => at(0, 0, event)
  const marked = setTremoloToNext(
    setGlissando(
      setGlissando(
        setTremolo(
          setArpeggio(written(FIGURED), [first(0)], 'down'),
          [first(1)],
          2,
        ),
        first(2),
        'straight',
      ),
      first(3),
      'wavy',
    ),
    at(0, 1, 0),
    3,
  )
  const [system = []] = await draw(marked)
  const lines = staffLines(system)[0] ?? []
  const [c, e, g, a] = headsOn(system, 'e0a4', lines)
  // The two halves of the second measure are drawn as whole notes: each
  // with the length of both.
  const [left, right, whole] = headsOn(system, 'e0a2', lines)
  assert.ok(c && e && g && a && left && right && whole)
  const wave = system.find(({ text }) => /^(eaaa)+$/.test(text))
  const arrow = system.find(({ text }) => text === 'eb7c')
  assert.ok(wave && arrow)
  assert.ok(wave.x < c.x && wave.x > c.x - 15)
  assert.ok(arrow.x < c.x && arrow.y > c.y)
  // The second note's stem goes down from the left of its head at 35, for
  // three and a half spaces. The strokes are midway between the head's own
  // space and the stem's tip.
  const [strokes] = stacked(system, 'tremolo')
  assert.ok(strokes)
  assert.equal(strokes.text, 'e221')
  assert.ok(Math.abs(strokes.x - e.x) <= 2)
  assert.deepEqual([e.y, strokes.y], [35, 57.5])
  const [straight, wavy] = stacked(system, 'glissando')
  assert.ok(straight && wavy)
  const [fromX = 0, fromY, toX = 0, toY] = straight.path
  assert.ok(fromX > g.box.right && fromX < g.box.right + 8)
  assert.ok(toX < a.box.left && toX > a.box.left - 8)
  assert.deepEqual([fromY, toY], [g.y, a.y])
  assert.match(wavy.text, /^(eaaf)+$/)
  assert.ok(wavy.x > a.box.right && wavy.x < left.box.left)
  assert.equal(wavy.y, a.y)
  const between = stacked(system, 'alternating-tremolo')
  assert.equal(between.length, 3)
  for (const stroke of between) {
    assert.ok(stroke.box.left >= left.box.right)
    assert.ok(stroke.box.right <= right.box.left)
  }
})

test('a guitar’s arpeggio sign is before the note and before its fret on the tablature', async () => {
  const score = setArpeggio(
    written([['E4/q G4/q B3/h']], { instrument: 'guitar' }),
    [at(0, 0, 1)],
    'up',
  )
  const [system = []] = await draw(showing(score, { showTab: true }))
  const signs = system.filter(({ text }) => /^(eaa9)+$/.test(text))
  assert.deepEqual(
    signs.map((sign) => sign.in[0]),
    ['stavenote', 'tabnote'],
  )
  const [, third] = marksIn(system, 'tabnote').filter(({ text }) =>
    /^\d$/.test(text),
  )
  const [, onTab] = signs
  assert.ok(third && onTab)
  assert.equal(third.text, '3')
  assert.ok(onTab.x < third.x && onTab.x > third.x - 20)
})

test('an arpeggio, a tremolo, and a glissando typed on a drawn score are drawn as a fresh drawing has them', async () => {
  const score = written(FIGURED)
  const first = (event: number) => at(0, 0, event)
  const spread = await drawnAfterTyping(score, 0, 'arpeggio down')
  assert.deepEqual(spread, await draw(setArpeggio(score, [first(0)], 'down')))
  const struck = await drawnAfterTyping(score, 1, 'tremolo 2')
  assert.equal(stacked(struck[0] ?? [], 'tremolo').length, 1)
  assert.deepEqual(struck, await draw(setTremolo(score, [first(1)], 2)))
  const between = await drawnAfterTyping(score, 4, 'between 3')
  assert.equal(stacked(between[0] ?? [], 'alternating-tremolo').length, 3)
  assert.deepEqual(between, await draw(setTremoloToNext(score, at(0, 1, 0), 3)))
  const glided = await drawnAfterTyping(score, 2, 'glissando')
  assert.equal(stacked(glided[0] ?? [], 'glissando').length, 1)
  assert.deepEqual(
    glided,
    await draw(setGlissando(score, first(2), 'straight')),
  )
  // One that leads over the barline is drawn from its own measure.
  const over = await drawnAfterTyping(score, 3, 'wavy glissando')
  assert.equal(stacked(over[0] ?? [], 'glissando').length, 1)
  assert.deepEqual(over, await draw(setGlissando(score, first(3), 'wavy')))
})

// Four notes on one string, from C to D and back to an open B.
const ON_ONE_STRING = [['C4/q D4/q C4/q B3/q', 'C4/w']]

function joined(...ways: Legato[]): Score {
  return ways.reduce(
    (score, legato, event) => setLegato(score, at(0, 0, event), 0, legato),
    showing(written(ON_ONE_STRING, { instrument: 'guitar' }), {
      showTab: true,
    }),
  )
}

// The frets of a system's tablature, from the left.
function fretsOf(system: Mark[]): Mark[] {
  return marksIn(system, 'tabnote').filter(({ text }) => /^\d+$/.test(text))
}

test('a guitar’s hammer-on and pull-off have one slur over the staff and their letters over the tablature, each between its two frets', async () => {
  const [system = []] = await draw(joined('hammerOn', 'pullOff'))
  assert.equal(slurPaths(system).length, 1)
  const [first, second, third] = fretsOf(system)
  const letters = marksIn(system, 'legato').filter(({ text }) => text !== '')
  assert.ok(first && second && third)
  assert.deepEqual(
    letters.map(({ text }) => text),
    ['H', 'P'],
  )
  const [h, p] = letters
  assert.ok(h && p)
  assert.ok(h.box.left > first.box.right && h.box.right < second.box.left)
  assert.ok(p.box.left > second.box.right && p.box.right < third.box.left)
  assert.ok(h.y < first.box.top - 10)
})

test('a run of hammer-ons and pull-offs over many lines leaves every line drawn, those it goes right through too', async () => {
  const measures = Array.from({ length: 8 }, () => 'C4/q D4/q C4/q D4/q')
  const plain = showing(
    written([[...measures, 'C4/w']], { instrument: 'guitar' }),
    {
      showTab: true,
    },
  )
  let score = plain
  for (let measure = 0; measure < 8; measure += 1) {
    for (const [event, way] of (
      ['hammerOn', 'pullOff', 'hammerOn', 'pullOff'] as const
    ).entries()) {
      score = setLegato(score, at(0, measure, event), 0, way)
    }
  }
  const systems = await draw(score, 390, 'large')
  assert.ok(systems.length >= 4, `${systems.length} lines`)
  assert.equal(systems.length, (await draw(plain, 390, 'large')).length)
  assert.equal(systems.flatMap(fretsOf).length, 33)
})

test('a hammer-on in a file whose notes say no string is drawn with no arc where the other voice puts the two on different strings', async () => {
  const score = structuredClone(
    showing(written([['D3/h E3/h']], { instrument: 'guitar' }), {
      showTab: true,
    }),
  )
  const [measure] = score.parts[0]?.staves[0]?.measures ?? []
  const [first] = measure?.voices[0]?.events ?? []
  assert.ok(measure && first?.notes[0])
  first.notes[0].legato = 'hammerOn'
  measure.voices.push({ events: [event('E3/w')] })
  const [system = []] = await draw(score)
  assert.equal(fretsOf(system).length, 3)
  assert.deepEqual(marksIn(system, 'legato'), [])
})

test('a guitar’s slide is a line from head to head and from fret to fret, slanted the way the pitch goes, under a slur, and a glissando is the same line with none', async () => {
  const [slid = []] = await draw(joined('slide', 'slide'))
  const lines = stacked(slid, 'glissando').map(({ path }) => path)
  assert.equal(lines.length, 4)
  const rises = lines.map(([, from = 0, , to = 0]) => from > to)
  assert.deepEqual(rises, [true, false, true, false])
  assert.equal(slurPaths(slid).length, 1)
  const [first, second] = fretsOf(slid)
  const [, , onTab = []] = lines
  assert.ok(first && second)
  assert.ok((onTab[0] ?? 0) > first.box.right)
  assert.ok((onTab[2] ?? Infinity) < second.box.left)

  const [glided = []] = await draw(
    setGlissando(joined(), at(0, 0, 0), 'straight'),
  )
  assert.equal(stacked(glided, 'glissando').length, 2)
  assert.equal(slurPaths(glided).length, 0)
})

test('a guitar’s slide into a note from none ends at its head and at its fret, outside its accidental, and one off it starts there', async () => {
  const score = showing(written([['C#4/h D4/h']], { instrument: 'guitar' }), {
    showTab: true,
  })
  const marked = setSlideOut(
    setSlideIn(score, at(0, 0, 0), 0, 'up'),
    at(0, 0, 1),
    0,
    'down',
  )
  const [system = []] = await draw(marked)
  const lines = stacked(system, 'glissando').map(({ path }) => path)
  assert.equal(lines.length, 4)
  const sharp = system.find(({ text }) => text === SHARP)
  const [first, second] = fretsOf(system)
  const [, half] = headsOn(system, 'e0a3', staffLines(system)[0] ?? [])
  assert.ok(sharp && first && second && half)
  // They are drawn with their notes: the staff's two and then the
  // tablature's.
  const [into, off, intoFret, offFret] = lines
  assert.ok(into && off && intoFret && offFret)
  const isNear = (x = 0, edge = 0) => Math.abs(x - edge) < 6
  const [, , intoX = Infinity] = into
  assert.ok(isNear(intoX, sharp.box.left) && intoX <= sharp.box.left)
  assert.ok(isNear(intoFret[2], first.box.left))
  assert.ok(isNear(off[0], half.box.right))
  assert.ok(isNear(offFret[0], second.box.right))
  const isRising = ([, from = 0, , to = 0]: number[]) => from > to
  assert.deepEqual([into, intoFret, off, offFret].map(isRising), [
    true,
    true,
    false,
    false,
  ])
})

test('a guitar’s bend is an arrow with how far it goes over the staff and over the tablature, clear of what else is over its note', async () => {
  const score = showing(written([['D4/h D4/h']], { instrument: 'guitar' }), {
    showTab: true,
  })
  const bent = setBend(
    setBend(setPluck(score, at(0, 0, 0), 0, 'i'), at(0, 0, 0), 0, { by: 2 }),
    at(0, 0, 1),
    0,
    { by: 1, before: true },
  )
  const [system = []] = await draw(bent)
  const [top = 0] = staffLines(system)[0] ?? []
  const amounts = system.filter(({ text }) => ['full', '½'].includes(text))
  assert.deepEqual(
    amounts.map(({ text }) => text),
    ['full', '½', 'full', '½'],
  )
  const [onStaff, , onTab] = amounts
  const [fret] = fretsOf(system)
  const [letter] = stacked(system, 'pluck')
  assert.ok(onStaff && onTab && fret && letter)
  assert.ok(onStaff.box.bottom < top && onStaff.box.top > letter.box.bottom - 4)
  assert.ok(onTab.box.bottom < fret.box.top)
  assert.ok(onTab.box.top > (staffLines(system)[0]?.at(-1) ?? 0))
})

const BROKEN = [['C5/q E5/q G5/q A4/q', 'C5/w']]

test('a breath mark is over the staff and a caesura through its top line, each before the next note or the barline, and sfz is drawn in the letters of a dynamic', async () => {
  const first = (event: number) => at(0, 0, event)
  const marked = setDynamic(
    toggleArticulation(
      setBreak(
        setBreak(written(BROKEN), [first(0)], 'breath'),
        [first(3)],
        'caesura',
      ),
      [first(1)],
      'staccatissimo',
    ),
    first(2),
    'sfz',
  )
  const [system = []] = await draw(marked)
  const lines = staffLines(system)[0] ?? []
  const [c, e, , a] = headsOn(system, 'e0a4', lines)
  const [whole] = headsOn(system, 'e0a2', lines)
  const [breath, caesura] = stacked(system, 'break')
  assert.ok(c && e && a && whole && breath && caesura)
  assert.deepEqual([breath.text, caesura.text], ['e4ce', 'e4d1'])
  // The staff's top line is drawn from 30 to 31. The comma is written a
  // space over it, and the caesura on the second line, from where its
  // strokes rise through the top one.
  assert.equal(lines[0], 30.5)
  assert.deepEqual([breath.y, caesura.y], [20, 40])
  assert.ok(breath.x > c.box.right && breath.textEnd < e.box.left)
  assert.ok(breath.textEnd > e.box.left - 15)
  assert.ok(caesura.x > a.box.right && caesura.textEnd < whole.box.left)
  // The wedge is over the second note, whose stem goes down.
  const wedge = system.find(({ text }) => text === 'e4a6')
  assert.ok(wedge)
  assert.ok(wedge.y < e.y && Math.abs(wedge.x - e.x) < 8)
  // The letters s, f, and z of the music font.
  assert.ok(system.some(({ text }) => text === 'e524e522e525'))
})

test('a breath mark, a caesura, a staccatissimo, and an sfz typed on a drawn score are drawn as a fresh drawing has them', async () => {
  const score = written(BROKEN)
  const first = (event: number) => at(0, 0, event)
  const breathed = await drawnAfterTyping(score, 0, 'breath')
  assert.equal(stacked(breathed[0] ?? [], 'break').length, 1)
  assert.deepEqual(breathed, await draw(setBreak(score, [first(0)], 'breath')))
  const cut = await drawnAfterTyping(score, 3, 'caesura')
  assert.equal(stacked(cut[0] ?? [], 'break').length, 1)
  assert.deepEqual(cut, await draw(setBreak(score, [first(3)], 'caesura')))
  const wedged = await drawnAfterTyping(score, 1, 'staccatissimo')
  assert.deepEqual(
    wedged,
    await draw(toggleArticulation(score, [first(1)], 'staccatissimo')),
  )
  const struck = await drawnAfterTyping(score, 2, 'sfz')
  assert.deepEqual(struck, await draw(setDynamic(score, first(2), 'sfz')))
})

const WORDED = [['C5/q E5/q G5/q A4/q', 'C5/w']]

test('words are over the staff at their note or under it, and a rehearsal mark is in a box over its barline and over the words', async () => {
  const first = (event: number) => at(0, 0, event)
  const marked = setMeasureMeta(
    setWords(
      setWords(written(WORDED), first(0), 'dolce', 'below'),
      first(2),
      'pizz.',
    ),
    1,
    { rehearsal: 'B' },
  )
  const [system = []] = await draw(marked)
  const lines = staffLines(system)[0] ?? []
  const [c, , g] = headsOn(system, 'e0a4', lines)
  const [whole] = headsOn(system, 'e0a2', lines)
  const under = system.find(({ text }) => text === 'dolce')
  const over = system.find(({ text }) => text === 'pizz.')
  const [letter] = stacked(system, 'rehearsal')
  assert.ok(c && g && whole && under && over && letter)
  assert.equal(letter.text, 'B')
  const [top = NaN, , , , bottom = NaN] = lines
  assert.ok(over.y < top && under.y > bottom)
  assert.ok(Math.abs(over.x - g.box.left) < 8)
  assert.ok(Math.abs(under.x - c.box.left) < 8)
  assert.ok(letter.y < over.y)
  assert.ok(letter.x > g.box.right && letter.x < whole.box.left)
})

test('the words at two notes in a row stand at least a space apart on a page too narrow for more', async () => {
  const over = setWords(written(WORDED), at(0, 0, 0), 'poco a poco')
  const score = setWords(over, at(0, 0, 1), 'cantabile')
  const [system = []] = await draw(score, 300)
  const first = system.find(({ text }) => text === 'poco a poco')
  const second = system.find(({ text }) => text === 'cantabile')
  assert.ok(first && second)
  // A space is 4 wide at the size of the words.
  const gap = second.box.left - first.box.right
  assert.ok(gap > 3.5, `${gap} apart`)
})

test('words and a rehearsal mark typed on a drawn score are drawn as a fresh drawing has them', async () => {
  const score = written(WORDED)
  const first = (event: number) => at(0, 0, event)
  const over = await drawnAfterTyping(score, 2, 'text pizz.')
  assert.ok(over[0]?.some(({ text }) => text === 'pizz.'))
  assert.deepEqual(over, await draw(setWords(score, first(2), 'pizz.')))
  const under = await drawnAfterTyping(score, 0, 'expression dolce')
  assert.deepEqual(
    under,
    await draw(setWords(score, first(0), 'dolce', 'below')),
  )
  const lettered = await drawnAfterTyping(score, 0, 'rehearsal A')
  assert.equal(stacked(lettered[0] ?? [], 'rehearsal')[0]?.text, 'A')
  assert.deepEqual(
    lettered,
    await draw(setMeasureMeta(score, 0, { rehearsal: 'A' })),
  )
})

test('the room over and under a staff grows only by what stands there', async () => {
  const plain = written([['C5+E5+G5/w'], ['C3/w']], { instrument: 'piano' })
  // How far the upper staff is from the top of the page and from the lower one.
  const roomOf = async (score: Score) => {
    const [system = []] = await draw(score)
    const [upper, lower] = staffLines(system).map(edgesOf)
    assert.ok(upper && lower)
    return [upper.top, lower.top - upper.bottom].map(Math.floor)
  }
  // The G reaches a space over the staff, and a finger's number stands in
  // the room there is over it already. A chord symbol is higher than that.
  assert.deepEqual(await roomOf(plain), [30, 50])
  assert.deepEqual(await roomOf(fingered(plain, UPPER, [['1']])), [30, 50])
  assert.deepEqual(
    await roomOf(setChordSymbol(plain, UPPER_FIRST, 'C')),
    [36, 50],
  )
  // A name stands a space under the foot of the clef, and each of the other
  // two names of a chord takes 1.4 spaces more.
  const named = (score: Score) => showing(score, { showNoteNames: true })
  const one = written([['C5/w'], ['C3/w']], { instrument: 'piano' })
  assert.deepEqual(await roomOf(named(one)), [25, 68])
  assert.deepEqual(await roomOf(named(plain)), [30, 96])
})

const FORTISSIMO = 'e522e522'
const LINE_OF_WORDS = 'Right hand two octaves higher, and gently at first'

// Puts everything there is a place for over or under a staff on a score of
// four measures, with an octave line over its first three.
function crowded(score: Score, kind: OctaveLineKind, isSung: boolean): Score {
  const full = structuredClone(score)
  const isAbove = kind === '8va'
  const [part] = full.parts
  assert.ok(part)
  const { instrument } = part
  Object.assign(part, {
    showNoteNames: true,
    showFingerings: true,
    ...(instrument === 'guitar' ? { showTab: true, capo: 2 } : {}),
  } satisfies Partial<Part>)
  part.staves.forEach((staff, s) => {
    staff.octaveLines = [{ kind, ...quarters([0, 0], [3, 0]) }]
    staff.measures.forEach((measure, m) => {
      const events = measure.voices[0]?.events ?? []
      events.forEach((event, e) => {
        event.notes.forEach((note, n) => {
          if (e % 2 === 1) note.inParentheses = true
          if (e % 3 === 1) note.broughtOut = true
          if (instrument === 'piano') {
            note.finger = n === 0 ? 1 : 3
            if (m < 2) note.fingerCircled = true
          }
          if (instrument === 'guitar') {
            note.pluck = 'p'
            if (m === 0) note.legato = 'slide'
            if (m === 3) note.bend = { by: 2 }
          }
        })
        if (e % 2 === 0) event.articulations = ['staccato', 'accent']
        if (e % 2 === 0 && m !== 1 && event.notes.length > 0) {
          event.ornament = { kind: 'trill', line: true, alter: -1 }
        }
        if (s === 0 && isSung) {
          event.lyrics = [
            {
              verse: 1,
              text: 'gay',
              ...(m === 0 ? { hyphenAfter: true } : {}),
            },
            { verse: 2, text: 'lap' },
          ]
        }
      })
      const [first] = events
      assert.ok(first)
      const [note] = first.notes
      Object.assign(first, {
        ...(note && {
          grace: {
            pitches: [{ ...note, alter: 1 }],
            slashed: true,
            slurred: true,
          },
        }),
        fermata: true,
        dynamic: 'ff',
        words: 'gypsy',
        ...(isAbove ? {} : { wordsBelow: true }),
        chordSymbol: 'Bbm7(b5)/Gb',
      } satisfies Partial<Event>)
      if (m % 2 === 0) {
        Object.assign(first, {
          slurStart: true,
          hairpinStart: 'crescendo',
          ...(s === 1 ? { pedalStart: true } : {}),
        } satisfies Partial<Event>)
      }
      const second = events[1]
      if (m === 0 && second) {
        second.words = LINE_OF_WORDS
        if (!isAbove) second.wordsBelow = true
      }
      const last = events.at(m === 1 ? 3 : 0)
      if (m % 2 === 1 && last) {
        Object.assign(last, {
          slurEnd: true,
          hairpinEnd: true,
          ...(s === 1 ? { pedalEnd: true } : {}),
        } satisfies Partial<Event>)
      }
    })
  })
  const metas: Partial<MeasureMeta>[] = [
    { tempo: 90, tempoWords: 'Allegro', rehearsal: 'A' },
    { ending: [1], repeatEnd: true, segno: true, tempoWords: 'rit.' },
    { ending: [2], toCoda: true, tempo: 60 },
    { coda: true, jump: 'dsAlCoda' },
  ]
  metas.forEach((meta, index) =>
    Object.assign(full.measures[index] ?? {}, meta),
  )
  return full
}

// What is drawn as one thing with the notes and their staff, and may touch.
const MUSIC = [
  ...['stave', 'stavebarline', 'clef', 'timesignature', 'stavenote', 'beam'],
  ...['slur', 'stavetie', 'glissando', 'tabnote', 'legato'],
]
// What is made of several marks, which may touch each other.
const JOINED = [
  ...['music', 'ending', 'tempo', 'tuplet', 'rehearsal', 'hairpin', 'pedal'],
  ...['octave-line-8va', 'octave-line-8vb', 'fingering'],
]

// What a mark of a crowded score belongs to. The lines and the brace that
// join the staves at their left end belong to nothing.
function thingOf({ in: [group], text, height }: Mark): string | undefined {
  if (group) return MUSIC.includes(group) ? 'music' : group
  if (text === '') return height > 0 && height < 20 ? 'ending' : undefined
  if (/^\d\.$/.test(text)) return 'ending'
  if (/^\d$/.test(text)) return 'measure-number'
  // A narrow page has it in rows, which stand clear of one another too.
  if (text.length > 3 && LINE_OF_WORDS.includes(text)) return 'line of words'
  return /^(Allegro|[(=)]|90|60|eca5)$/.test(text) ? 'tempo' : text
}

// The things of a crowded score's system that are on one another.
function meetingIn(system: Mark[]): string[] {
  const things = system.flatMap((mark) => {
    const thing = thingOf(mark)
    return thing ? [{ mark, thing }] : []
  })
  return things.flatMap((one, index) =>
    things
      .slice(index + 1)
      .filter(({ thing }) => thing !== one.thing || !JOINED.includes(thing))
      .filter(({ mark }) => meet(mark, one.mark))
      .map(({ thing }) => `${one.thing} on ${thing}`),
  )
}

// The notes under an octave line sound an octave from where they are drawn.
const HIGH = [
  'A6/q C7/q E7/q D7/q',
  'C7/e3 D7/e3 E7/e3 C7/q A6/e G6/e F6/q',
  'G6/h E7/h',
  'C6/w',
]
const LOW = [
  'C3/q D3/q E3/q F3/q',
  'E3/e3 D3/e3 C3/e3 C3/q D3/e E3/e C3/q',
  'C3/h F3/h',
  'C5/w',
]

function down(measures: string[], octaves: number): string[] {
  return measures.map((measure) =>
    measure.replaceAll(/\d(?=\/)/g, (octave) => `${Number(octave) - octaves}`),
  )
}

// The measures of each staff of an instrument. The guitar's clef has an 8 under
// it, and a piano's left hand has the bass clef.
const STAVES = {
  recorder: (measures: string[]) => [measures],
  guitar: (measures: string[]) => [down(measures, 1)],
  piano: (measures: string[]) => [measures, down(measures, 2)],
}
const INSTRUMENTS = ['recorder', 'guitar', 'piano'] as const

test('nothing over or under a staff is on anything else, with all of it on high and low notes, for each instrument, on a phone and a desktop', async () => {
  // A piano's left hand with no staff for the right one.
  const lone = (measures: string[]) => {
    const rests = measures.map(() => 'r/w')
    const both = written([rests, down(measures, 2)], { instrument: 'piano' })
    const alone = setStaffCount(both, 0, 1)
    assert.ok(alone)
    return alone
  }
  const instruments = INSTRUMENTS.map((instrument) => ({
    name: instrument,
    over: written(STAVES[instrument](HIGH), { instrument }),
    under: written(STAVES[instrument](LOW), { instrument }),
  }))
  const leftHand = { name: 'left hand', over: lone(HIGH), under: lone(LOW) }
  const drawn = new Set<string | undefined>()
  for (const { name, over, under } of [...instruments, leftHand]) {
    for (const score of [
      crowded(over, '8va', true),
      crowded(under, '8vb', false),
      crowded(under, '8vb', true),
    ]) {
      // The least room a line has at the sizes there are, and the most.
      const systems = [
        ...(await draw(score, 390, 'large')),
        ...(await draw(score, 1200, 'small')),
      ]
      assert.deepEqual(systems.flatMap(meetingIn), [], name)
      for (const mark of systems.flat()) drawn.add(thingOf(mark))
    }
  }
  assert.deepEqual(
    [...drawn].filter((thing) => thing !== undefined).toSorted(),
    [
      ...['music', 'ornament', 'ornamentSign', 'finger', 'pluck', 'fermata'],
      ...['tuplet', 'hairpin', 'octave-line-8va', 'octave-line-8vb', 'pedal'],
      ...[
        'gypsy',
        'line of words',
        'gay',
        '-',
        'lap',
        'verse-number',
        'B♭m7(♭5)/G♭',
        FORTISSIMO,
      ],
      ...['note-name', 'fingering', 'no-fingering', 'Capo 2'],
      ...['ending', 'tempo', 'tempo-words', 'segno', 'coda', 'jump'],
      ...['rehearsal', 'measure-number'],
    ].toSorted(),
  )
})

// Names a chord at every slash but those at the start of a measure.
function strummed(score: Score): Score {
  const named = structuredClone(score)
  for (const { measures } of named.parts.flatMap(({ staves }) => staves)) {
    for (const { events } of measures.flatMap(({ voices }) => voices)) {
      for (const event of events.slice(1)) {
        if (event.slash) event.chordSymbol = 'F#m7'
      }
    }
  }
  return named
}

const RHYTHM = [
  'strum/q. strum/e~ strum/h',
  'strum/e3 strum/e3 strum/e3 strum/q strum/h',
  'strum/h r/q strum/q',
  'strum/w',
]
const BEATS = 'beat/q beat/q beat/q beat/q'

function both(upper: string[], lower: string[]): string[] {
  return upper.map((measure, index) => `${measure} | ${lower[index]}`)
}

// Measures with slashes, by where the slashes are.
const SLASHED = {
  alone: RHYTHM,
  'among notes': [
    'strum/e strum/e A6/q beat/q C3/q',
    BEATS,
    'G6/h strum/h',
    BEATS,
  ],
  'over low notes': both([...RHYTHM.slice(0, 3), BEATS], LOW),
  'under high notes': both(
    ['A6/h E7/h', ...HIGH.slice(1)],
    [...RHYTHM.slice(0, 3), BEATS],
  ),
}

for (const instrument of INSTRUMENTS) {
  test(`nothing over or under a staff of a ${instrument} with slashes in it is on anything else, with a chord named off the beat, in one voice and over and under another, on a phone and a desktop`, async () => {
    for (const [name, measures] of Object.entries(SLASHED)) {
      const plain = strummed(
        written(STAVES[instrument](measures), { instrument }),
      )
      for (const kind of ['8va', '8vb'] as const) {
        const score = crowded(plain, kind, kind === '8va')
        const systems = [
          ...(await draw(score, 390, 'large')),
          ...(await draw(score, 1200, 'small')),
        ]
        const where = `${name}, ${kind}`
        assert.deepEqual(systems.flatMap(meetingIn), [], where)
      }
    }
  })
}

test('a line of words at a note runs on over the measures after it without parting the notes, ends on the page, and is set in rows on a phone', async () => {
  const measures = Array.from({ length: 4 }, () => HALVES)
  const plain = written([measures])
  const text = 'Right hand two octaves higher, and very slowly at first'
  const long = setWords(plain, at(0, 1, 0), text)
  const isWords = (mark: Mark) => /^[A-Za-z ,]{6,}$/.test(mark.text)
  const heads = (system: Mark[] = []) =>
    system.filter(({ text }) => isHead(text)).map(({ x }) => Math.round(x))
  const [without] = await draw(plain, 700)
  const [wide = []] = await draw(long, 700)
  assert.deepEqual(heads(wide), heads(without))
  assert.deepEqual(
    wide.filter(isWords).map((mark) => mark.text),
    [text],
  )
  // At the last note it is moved back to end with the staff.
  const [late = []] = await draw(setWords(plain, at(0, 3, 1), text), 700)
  const edge = Math.max(...late.map(({ box }) => box.right))
  const [moved] = late.filter(isWords)
  assert.ok(moved && moved.box.right <= edge && moved.box.left > 26)
  const onPhone = (await draw(long, 320)).flat().filter(isWords)
  assert.equal(onPhone.map((mark) => mark.text).join(' '), text)
  assert.ok(onPhone.length > 1)
})

test('a line of words under a staff runs on under the stems of the notes after its own', async () => {
  const score = written([['C5/w', 'G4+D5/q G4+D5/q G4+D5/q G4+D5/q']])
  const text = 'Right hand one octave higher than it is written here'
  const [system = []] = await draw(
    setWords(score, at(0, 0, 0), text, 'below'),
    600,
  )
  const words = system.find((mark) => mark.text === text)
  const stems = marksIn(system, 'stem')
  const lowest = Math.max(...stems.map(({ box }) => box.bottom))
  assert.ok(words && stems.length === 4)
  assert.ok(words.box.right > (stems[0]?.box.left ?? Infinity))
  assert.ok(words.box.top > lowest)
})

test('a note in parentheses has one on each side of its own head, and one brought out has a larger head on the same stem', async () => {
  const plain = written([['C4+E4+G4/q C4/q C5/h']])
  const flagged = setNoteFlag(
    plain,
    [{ at: at(0, 0, 0), place: 1 }],
    'inParentheses',
    true,
  )
  const large = [
    { at: at(0, 0, 0), place: 2 },
    { at: at(0, 0, 1), place: 0 },
    { at: at(0, 0, 2), place: 0 },
  ]
  const [system = []] = await draw(
    setNoteFlag(flagged, large, 'broughtOut', true),
  )
  const lines = staffLines(system)[0] ?? []
  const quarters = headsOn(system, 'e0a4', lines)
  const [half] = headsOn(system, 'e0a3', lines)
  const [g, e, c, alone] = quarters.toSorted(
    (a, b) => Math.round(a.x - b.x) || a.y - b.y,
  )
  assert.ok(g && e && c && alone && half)
  const sizes = [g, e, c, alone, half].map(({ size }) => size)
  assert.deepEqual(sizes, [40.5, 30, 30, 40.5, 40.5])
  const isParenthesis = ({ text }: Mark) => ['e0f5', 'e0f6'].includes(text)
  const [left, right, ...others] = system.filter(isParenthesis)
  assert.ok(left && right && others.length === 0)
  assert.deepEqual([left.y, right.y], [e.y, e.y])
  assert.ok(left.box.right <= e.box.left + 1 && right.box.left >= e.box.right)
  // The heads of a chord whose stem points up end together at the stem, and a
  // stem that points down is at the left edge of its head.
  assert.equal(g.box.right, c.box.right)
  const [first, second, third] = system.filter(
    (mark) => mark.in.at(-1) === 'stem',
  )
  assert.ok(first && second && third)
  assert.ok(Math.abs(first.x - c.box.right) < 1)
  assert.ok(Math.abs(second.x - alone.box.right) < 1)
  assert.ok(Math.abs(third.x - half.box.left) < 2)
})

test('a finger’s number in a circle stands in the middle of the circle, over the staff', async () => {
  const plain = written([['C5/q E5/q G5/h']], { instrument: 'piano' })
  const score = setFinger(plain, at(0, 0, 0), 0, 4)
  const ringed = setNoteFlag(
    score,
    [{ at: at(0, 0, 0), place: 0 }],
    'fingerCircled',
    true,
  )
  const [system = []] = await draw(ringed)
  const [number, circle] = stacked(system, 'finger')
  const [top = NaN] = staffLines(system)[0] ?? []
  assert.ok(number && circle)
  assert.equal(number.text, '4')
  const middle = ({ box }: Mark) => (box.left + box.right) / 2
  assert.equal(middle(number), middle(circle))
  // The number is 10 high from the line it is written on, and the circle leaves
  // 3 over it and under it.
  assert.equal(circle.box.right - circle.box.left, 16)
  assert.equal(number.y - circle.box.top, 13)
  assert.ok(circle.box.bottom < top)
})

// The characters of a slash that is filled in, and of a half note's.
const SLASH = 'e100'
const HALF_SLASH = 'e103'

test('a slash on each beat is filled in, on the middle line, with no stem and no dot, in 6/8 and in 2/2 as in 4/4', async () => {
  const times: { time: [number, number]; measure: string; count: number }[] = [
    { time: [4, 4], measure: 'beat/q beat/q beat/q beat/q', count: 4 },
    { time: [6, 8], measure: 'beat/q. beat/q.', count: 2 },
    { time: [2, 2], measure: 'beat/h beat/h', count: 2 },
  ]
  for (const { time, measure, count } of times) {
    const [system = []] = await draw(written([[measure]], { time }))
    const middle = staffLines(system)[0]?.[2] ?? NaN
    const slashes = system.filter(({ text }) => text === SLASH)
    assert.equal(slashes.length, count)
    // A character stands half a unit over the line drawn for it.
    assert.ok(slashes.every(({ y }) => y === middle - 0.5))
    assert.equal(marksIn(system, 'stem').length, 0)
    assert.equal(system.filter(({ text }) => text === DOT).length, 0)
  }
})

test('slashes in a rhythm have its stems, beam, dot, rest, and tie, and their articulations and their slur clear of them', async () => {
  const plain = written([
    ['(strum/q. strum/e strum/e strum/e~ strum/q)', 'strum/h r/h'],
  ])
  const score = toggleArticulation(
    toggleArticulation(plain, [at(0, 0, 0)], 'accent'),
    [at(0, 0, 1), at(0, 1, 0)],
    'staccatissimo',
  )
  const [system = []] = await draw(score)
  const slashes = system.filter(({ text }) => text === SLASH)
  const halves = system.filter(({ text }) => text === HALF_SLASH)
  assert.deepEqual([slashes.length, halves.length], [5, 1])
  assert.equal(marksIn(system, 'stem').length, 6)
  assert.equal(marksIn(system, 'stavetie').length, 1)
  const articulations = system.filter(({ text }) =>
    ['e4a0', 'e4a6'].includes(text),
  )
  const slur = marksIn(system, 'slur')
  assert.equal(articulations.length, 3)
  assert.ok(slur.length > 0)
  const touching = [...articulations, ...slur].filter((mark) =>
    [...slashes, ...halves].some((slash) => meet(mark, slash)),
  )
  assert.deepEqual(touching, [])
})

test('the slashes of two voices are just over and just under the staff, away from the notes of the other, and a chord’s name is over their stems', async () => {
  const beats = 'beat/q beat/q beat/q beat/q'
  const upper = written([['strum/h strum/q strum/q | E4/h F4/h']])
  const lower = written([[`C5/w | ${beats}`]])
  const [over = []] = await draw(setChordSymbol(upper, at(0, 0, 0), 'Am'))
  const [under = []] = await draw(lower)
  const [top = NaN] = staffLines(over)[0] ?? []
  const bottom = staffLines(under)[0]?.at(-1) ?? NaN
  // A character stands half a unit over the line drawn for it.
  const heights = (marks: Mark[]) =>
    marks
      .filter(({ text }) => [SLASH, HALF_SLASH].includes(text))
      .map(({ y }) => y + 0.5)
  assert.deepEqual(heights(over), [top - 5, top - 5, top - 5])
  assert.deepEqual(heights(under), [
    bottom + 5,
    bottom + 5,
    bottom + 5,
    bottom + 5,
  ])
  const stemTops = marksIn(over, 'stem').map(({ box }) => box.top)
  const name = over.find(({ text }) => text === 'Am')
  assert.ok(name && name.y < Math.min(...stemTops))
})

// The slur of the changed note passes over a triplet's bracket, which makes room
// for it, and a slide goes along the tablature after that.
test('a changed note has its own measure drawn again and no other, and its line is as one drawn whole', async () => {
  const at = { part: 0, staff: 0, voice: 0 }
  const note = { ...at, measure: 1, event: 2 }
  const plain = written(
    [
      [
        'E4/q G4/q A4/q G4/q',
        'E4/h r/q (E3/q',
        'D4/q3 D4/q3 D4/q3 B3/h)',
        'E3/q B3/q G3/h',
      ],
    ],
    { instrument: 'guitar' },
  )
  const before = setGlissando(
    {
      ...plain,
      parts: plain.parts.map((part) => ({ ...part, showTab: true })),
    },
    { ...at, measure: 3, event: 0 },
    'straight',
  )
  const page = await openDrawn(before, 1200)
  await page.keyboard.press('e')
  for (const key of [']', 'ArrowRight', 'ArrowRight']) {
    await page.keyboard.press(key)
  }
  await page.keyboard.press('Control+ArrowUp')
  const octaveUp = shiftSteps(before, [note], 7)
  assert.deepEqual(
    await drawings(page),
    await drawings(await openDrawn(octaveUp, 1200)),
  )
  const notes = await page.evaluateHandle(() => [
    ...document.querySelectorAll('.systems .vf-stavenote'),
  ])
  // This one is no higher than the others, so that the staff stays in its place.
  await page.keyboard.press('[')
  await page.keyboard.press('ArrowUp')
  const first = { ...at, measure: 0, event: 0 }
  assert.deepEqual(
    await drawings(page),
    await drawings(await openDrawn(shiftSteps(octaveUp, [first], 1), 1200)),
  )
  const stayed = await notes.evaluate((all) =>
    all.map(({ isConnected }) => isConnected),
  )
  assert.deepEqual(
    stayed,
    [4, 3, 4, 3].flatMap((count, measure) => Array(count).fill(measure > 0)),
  )
})
