// Rules of printed music, each checked on a small score by reading what
// was drawn. What is expected is written out from the rule.

import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  newScore,
  odeToJoy,
  scoreToFile,
  setChordSymbol,
  setClef,
  setDynamic,
  setFinger,
  setKey,
  setLyric,
  setPluck,
  setTime,
  toggleArticulation,
  toggleFermata,
  setMeasureMeta,
  setPickup,
  type Alter,
  type DurationBase,
  type Event,
  type EventRef,
  type Finger,
  type Instrument,
  type Part,
  type PluckingFinger,
  type Score,
  type Step,
} from '@gakufu/core'
import { chromium, type Browser } from 'playwright'
import { createServer, type ViteDevServer } from 'vite'
import { isHead, readMarks, type Mark } from './drawn.ts'

let server: ViteDevServer
let browser: Browser

before(async () => {
  server = await createServer({
    root: fileURLToPath(new URL('../..', import.meta.url)),
    logLevel: 'warn',
  })
  await server.listen()
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  })
})

after(async () => {
  await browser?.close()
  await server?.close()
})

// Opens a score in the app, in a window this wide and tall enough to have
// every system drawn, and reads the marks of each.
async function draw(score: Score, width = 1200): Promise<Mark[][]> {
  const context = await browser.newContext({
    viewport: { width, height: 10_000 },
  })
  const page = await context.newPage()
  await page.goto(server.resolvedUrls?.local[0] ?? '')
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
  const systems: Mark[][] = []
  for (const svg of await page.locator('.systems svg').all()) {
    systems.push(await svg.evaluate(readMarks))
  }
  await context.close()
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

// 'C#4+E4/q.' is a dotted quarter chord and 'r/h' a half rest. '~' after
// one ties it on, '(' before it starts a slur, and ')' after it ends one.
// 'C4/e3' is an eighth of a triplet.
function event(token: string): Event {
  const [names = '', length = ''] = token.replaceAll(/[()~]/g, '').split('/')
  const base = BASES[length[0] ?? '']
  if (!base) throw new RangeError(`${token} has no length`)
  const isTied = token.includes('~')
  return {
    duration: {
      base,
      dots: length.endsWith('.') ? 1 : 0,
      ...(length.endsWith('3') ? { tuplet: { actual: 3, normal: 2 } } : {}),
    },
    notes:
      names === 'r'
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

test('a last measure shortened by the pickup is not marked as short', async () => {
  const flags = async (last: string) => {
    const score = setPickup(written([['C5/q', HALVES, last]]), 0, true)
    return marksIn((await draw(score))[0] ?? [], 'short').length
  }
  assert.equal(await flags('C5/h.'), 0)
  assert.equal(await flags('C5/h'), 1)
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

test('a syllable held over slurred or tied notes has a line to the last of them', async () => {
  const notes = written([['(C5/q D5/q E5/q) F5/q', 'G5/h~ G5/q r/q', HALVES]])
  const [system = []] = await draw(
    sung(notes, 1, [
      [0, 0, 'oh'],
      [0, 3, 'my'],
      [1, 0, 'love'],
      [2, 0, 'sing-'],
      [2, 1, 'ing'],
    ]),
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
  // From the notes up: the numbers, the fermata over the 5, then the
  // dynamic and the chord symbol.
  assert.equal(fermata.text, FERMATA_OVER)
  assert.ok(fermata.y < five.y - NUMBER_HEIGHT)
  const highest = Math.min(
    fermata.y - FERMATA_HEIGHT,
    ...numbers.map(({ y }) => y - NUMBER_HEIGHT),
  )
  const dynamic = system.find(({ text }) => text === FORTE)
  const symbol = system.find(({ text }) => text === 'C')
  assert.ok(dynamic && symbol)
  assert.ok(dynamic.y < highest, 'the dynamic is over the marks')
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
