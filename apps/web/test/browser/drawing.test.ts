// What the page shows for a score, read back out of its drawing, against
// what MuseScore, music21, and Verovio say it must show.
// fixtures/expected/README.md says how their answers were made.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, describe, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { chromium, type Browser } from 'playwright'
import { createServer, type ViteDevServer } from 'vite'
import {
  clefName,
  drawnVoices,
  isHead,
  keySigns,
  noteName,
  readSystem,
  timeName,
  type DrawnMeasure,
  type DrawnSystem,
} from './drawn.ts'

const FIXTURES = new URL('../../../../fixtures/', import.meta.url)

const SCORES = [
  'every-key',
  'every-key-in-bass',
  'accidentals',
  'accidentals-in-a-key',
  'tied-accidentals',
  'two-voices',
  'values',
  'triplets',
  'beams-in-two-four',
  'beams-in-three-four',
  'beams-in-four-four',
  'beams-in-two-two',
  'beams-after-a-quarter-in-two-two',
  'beams-in-three-eight',
  'beams-in-six-eight',
  'beams-in-nine-eight',
  'beams-in-twelve-eight',
  'piano-range',
  'treble-below',
  'guitar-range',
].map((name) => ({ name, path: `expected/scores/${name}.musicxml` }))

const SONGS = [
  'arne-family-quarrel',
  'arne-weeders',
  'auld-lang-syne',
  'brahms-scheiden-und-meiden',
  'foster-jeanie',
  'hensel-bitte',
  'joplin-entertainer',
  'puget-adieu-cousine',
].map((name) => ({ name, path: `musicxml/${name}.mxl` }))

type ExpectedMeasure = {
  clef: string
  key: number
  time: string
  voices: string[][]
}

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

function expected(path: string) {
  return JSON.parse(
    readFileSync(new URL(`expected/${path}.json`, FIXTURES), 'utf8'),
  )
}

// The staves the app adds to a piano part that has one staff in its file: the
// other hand's, of rests. Each is given by its place on the page, its clef,
// and its length. All three scores are in C major and 4/4 throughout.
const EMPTY_STAVES: Record<
  string,
  { at: number; clef: string; measures: number }[]
> = {
  'piano-range': [
    { at: 1, clef: 'bass', measures: 8 },
    { at: 2, clef: 'treble', measures: 8 },
  ],
  'foster-jeanie': [{ at: 1, clef: 'bass', measures: 35 }],
  'joplin-entertainer': [{ at: 1, clef: 'bass', measures: 41 }],
}

// What the page must show of a score, staff by staff.
function expectedStaves(name: string): ExpectedMeasure[][] {
  const staves: ExpectedMeasure[][] = expected(`drawing/${name}`)
  for (const { at, clef, measures } of EMPTY_STAVES[name] ?? []) {
    const rest = { clef, key: 0, time: '4/4', voices: [['rest whole']] }
    staves.splice(at, 0, Array<ExpectedMeasure>(measures).fill(rest))
  }
  return staves
}

// Opens a file in the app and reads every system of it off the page.
async function drawingOf(path: string): Promise<DrawnSystem[]> {
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.goto(server.resolvedUrls?.local[0] ?? '')
  await page
    .locator('input[type=file]')
    .setInputFiles(fileURLToPath(new URL(path, FIXTURES)))
  await page.locator('.systems svg').first().waitFor()
  // The copy for paper has every system; the one on the screen has only
  // those near it.
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')))
  const systems = page.locator('.printed .system')
  assert.equal(
    await page.locator('.printed svg').count(),
    await systems.count(),
  )
  const drawing: DrawnSystem[] = []
  for (const svg of await page.locator('.printed svg').all()) {
    drawing.push(await svg.evaluate(readSystem))
  }
  await context.close()
  return drawing
}

// The staves of notation, without any tablature.
function notationStaves(measure: DrawnMeasure) {
  return measure.staves.filter(({ lines }) => lines.length === 5)
}

// An import fills the gaps of a song's voices with rests, so a song's notes
// are compared without any. The scores made for this test have no gaps.
function withoutRests(voices: string[][]): string[][] {
  return voices
    .map((names) => names.filter((name) => !name.startsWith('rest')))
    .filter((names) => names.length > 0)
}

function assertNotes(
  drawing: DrawnSystem[],
  staves: ExpectedMeasure[][],
  shown: (voices: string[][]) => string[][] = (voices) => voices,
) {
  const measures = drawing.flatMap((system) => system.measures)
  assert.equal(measures.length, staves[0]?.length)
  measures.forEach((measure, index) => {
    const voices = staves.flatMap((staff, number) =>
      (staff[index]?.voices ?? []).map((notes) => ({ staff: number, notes })),
    )
    const drawn = drawnVoices(measure.notes).map((notes, voice) => {
      const staff = notationStaves(measure)[voices[voice]?.staff ?? 0]
      assert.ok(staff)
      return notes.map((note) => noteName(note, staff, measure.beams))
    })
    // Ties are drawn apart from their notes.
    const written = voices.map(({ notes }) =>
      notes.map((note) => note.replaceAll('~', '')),
    )
    assert.deepEqual(shown(drawn), shown(written), `measure ${index}`)
  })
}

// How many ties end at a note of each measure.
function tiesInto({ measures, ties }: DrawnSystem): number[] {
  const arrivals = ties.flatMap(({ to }) => {
    const near = measures.flatMap(({ notes }, measure) =>
      notes
        .flatMap(({ glyphs }) => glyphs)
        .filter(({ code }) => isHead(code))
        .map(({ x, y }) => ({
          measure,
          across: Math.abs(x - to.x),
          along: Math.abs(y - to.y),
        }))
        .filter(({ across, along }) => across < 16 && along < 16),
    )
    return near.toSorted((a, b) => a.along - b.along)[0]?.measure ?? []
  })
  return measures.map(
    (_, measure) => arrivals.filter((arrival) => arrival === measure).length,
  )
}

// A key or time is shown where it changes, and a new clef before the
// barline there. Every system starts with a clef and a key.
function assertSigns(drawing: DrawnSystem[], staves: ExpectedMeasure[][]) {
  const keys = expected('key-signatures')
  let index = 0
  for (const { measures } of drawing) {
    measures.forEach((measure, place) => {
      notationStaves(measure).forEach((drawn, number) => {
        const now = staves[number]?.[index]
        const last = staves[number]?.[index - 1]
        const next = staves[number]?.[index + 1]
        assert.ok(now)
        const starts = place === 0
        assert.deepEqual(
          {
            clef: clefName(drawn.clef),
            nextClef: clefName(drawn.nextClef),
            // The naturals that take back the key before may be there or not.
            key: keySigns(drawn).filter((sign) => !sign.endsWith('n')),
            time: timeName(drawn),
          },
          {
            clef: starts ? now.clef : undefined,
            nextClef: next?.clef === now.clef ? undefined : next?.clef,
            key:
              starts || now.key !== last?.key
                ? (keys[now.clef][now.key] ?? [])
                : [],
            time: now.time === last?.time ? undefined : now.time,
          },
          `staff ${number}, measure ${index}`,
        )
      })
      index += 1
    })
  }
}

describe('every note is drawn on its line with its accidental, value, dots, and beam', () => {
  for (const { name, path } of SCORES) {
    test(name, async () => {
      assertNotes(await drawingOf(path), expectedStaves(name))
    })
  }
  for (const { name, path } of SONGS) {
    test(name, async () => {
      const drawing = await drawingOf(path)
      assertNotes(drawing, expectedStaves(name), withoutRests)
    })
  }
})

describe('every tie is drawn to the note it leads to', () => {
  for (const { name, path } of [...SCORES, ...SONGS]) {
    const staves = expectedStaves(name)
    const written = (staves[0] ?? []).map((_, index) => {
      const notes = staves.flatMap((staff) => staff[index]?.voices.flat() ?? [])
      return notes.join(' ').split('~').length - 1
    })
    if (written.every((count) => count === 0)) continue
    test(name, async () => {
      assert.deepEqual((await drawingOf(path)).flatMap(tiesInto), written)
    })
  }
})

describe('every clef, key signature, and time signature is drawn where it applies', () => {
  for (const { name, path } of [...SCORES, ...SONGS]) {
    test(name, async () => {
      assertSigns(await drawingOf(path), expectedStaves(name))
    })
  }
})
