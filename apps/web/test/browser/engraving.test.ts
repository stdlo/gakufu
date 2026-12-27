// Rules of printed music, each checked on a small score by reading what
// was drawn. What is expected is written out from the rule.

import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  newScore,
  scoreToFile,
  setClef,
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
