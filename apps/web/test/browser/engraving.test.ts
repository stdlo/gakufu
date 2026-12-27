// Rules of printed music, each checked on a small score by reading what
// was drawn. What is expected is written out from the rule.

import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  newScore,
  scoreToFile,
  setClef,
  setKey,
  setTime,
  setMeasureMeta,
  setPickup,
  type Alter,
  type DurationBase,
  type Event,
  type Instrument,
  type Score,
  type Step,
} from '@gakufu/core'
import { chromium, type Browser } from 'playwright'
import { createServer, type ViteDevServer } from 'vite'
import { readMarks, type Mark } from './drawn.ts'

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

// Opens a score in the app, in a window this wide, and reads the marks of
// each system.
async function draw(score: Score, width = 1200): Promise<Mark[][]> {
  const context = await browser.newContext({
    viewport: { width, height: 1000 },
  })
  const page = await context.newPage()
  await page.goto(server.resolvedUrls?.local[0] ?? '')
  await page.locator('input[type=file]').setInputFiles({
    name: 'score.gakufu',
    mimeType: 'application/json',
    buffer: Buffer.from(scoreToFile(score)),
  })
  await page.locator('.systems svg').first().waitFor()
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')))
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
function event(token: string): Event {
  const [names = '', length = ''] = token.replaceAll(/[()~]/g, '').split('/')
  const base = BASES[length[0] ?? '']
  if (!base) throw new RangeError(`${token} has no length`)
  const isTied = token.includes('~')
  return {
    duration: { base, dots: length.endsWith('.') ? 1 : 0 },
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
  const [first = [], second = []] = await draw(change(3), 440)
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
    400,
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
