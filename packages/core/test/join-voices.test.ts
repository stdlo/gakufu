import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  importMuseScore,
  importMusicXml,
  joinVoices,
  newScore,
  readMscz,
  readMxl,
  staffMeasureAt,
  hasMarks,
  type Event,
  type MeasureRef,
  type Score,
  type Step,
} from '../src/index.ts'

const STEPS: Step[] = ['C', 'D', 'E', 'F', 'G', 'A', 'B']

// Quarters in the fourth octave as 'C D - E', with `-` for a rest.
function quarters(written: string): Event[] {
  return written.split(' ').map((one) => ({
    duration: { base: 'quarter', dots: 0 },
    notes: STEPS.filter((step) => step === one).map((step) => ({
      step,
      alter: 0,
      octave: 4,
    })),
  }))
}

// A piano score whose upper staff has these voices in its measures.
function scoreOf(...measures: string[][]): Score {
  const score = newScore({
    id: 'test',
    title: 'Test',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: measures.length,
  })
  measures.forEach((voices, measure) => {
    staffMeasureAt(score, { part: 0, staff: 0, measure }).voices = voices.map(
      (voice) => ({ events: quarters(voice) }),
    )
  })
  return score
}

function written(score: Score): string[][] {
  return score.measures.map((_, measure) =>
    staffMeasureAt(score, { part: 0, staff: 0, measure }).voices.map(
      ({ events }) =>
        events.map(({ notes: [note] }) => note?.step ?? '-').join(' '),
    ),
  )
}

function everyMeasure(score: Score): MeasureRef[] {
  return score.measures.map((_, measure) => ({ part: 0, staff: 0, measure }))
}

function joined(score: Score) {
  const result = joinVoices(score, everyMeasure(score))
  return {
    written: written(result.score),
    joined: result.joined.map(({ measure }) => measure),
    apart: result.apart.map(({ measure, why }) => `${measure} ${why}`),
  }
}

function eventOf(score: Score, measure: number, voice: number, event: number) {
  const { voices } = staffMeasureAt(score, { part: 0, staff: 0, measure })
  const found = voices[voice]?.events[event]
  assert.ok(found)
  return found
}

test('notes beside a voice of rests are the one voice, with their own rests', () => {
  const score = scoreOf(
    ['C D E F'],
    ['- - - -', '- C - D'],
    ['C D E F', '- - - -'],
  )
  assert.deepEqual(joined(score), {
    written: [['C D E F'], ['- C - D'], ['C D E F']],
    joined: [1, 2],
    apart: [],
  })
})

test('a voice of rests with a mark is left', () => {
  const score = scoreOf(['- - - -', 'C D E F'])
  eventOf(score, 0, 0, 3).fermata = true
  assert.deepEqual(joined(score), {
    written: written(score),
    joined: [],
    apart: ['0 marked rest'],
  })
})

test('measures joined by a slur are made one voice together, and the slur goes with its notes', () => {
  const score = scoreOf(
    ['- - - -', 'C D E F'],
    ['- - - -', 'G F E D'],
    ['- - - -', 'C D E F'],
  )
  eventOf(score, 0, 1, 3).slurStart = true
  eventOf(score, 1, 1, 0).slurEnd = true
  const result = joinVoices(score, everyMeasure(score))
  assert.deepEqual(written(result.score), [
    ['C D E F'],
    ['G F E D'],
    ['C D E F'],
  ])
  assert.equal(eventOf(result.score, 0, 0, 3).slurStart, true)
  assert.equal(eventOf(result.score, 1, 0, 0).slurEnd, true)
})

test('a measure is left when its slur ends in a measure of two voices', () => {
  const score = scoreOf(
    ['- - - -', 'C D E F'],
    ['- - - -', 'C D E F'],
    ['G G G G', 'C C C C'],
  )
  eventOf(score, 2, 0, 0).duration = { base: 'half', dots: 0 }
  eventOf(score, 1, 1, 3).slurStart = true
  eventOf(score, 2, 1, 0).slurEnd = true
  const { joined: done, apart } = joined(score)
  assert.deepEqual([done, apart], [[0], ['1 goes on', '2 sound together']])
})

const FIXTURES = new URL('../../../fixtures/', import.meta.url)

function importFixture(file: string): Score {
  const bytes = readFileSync(new URL(file, FIXTURES))
  if (file.endsWith('.mscz'))
    return importMuseScore(readMscz(bytes), 'id').score
  if (file.endsWith('.mscx')) {
    return importMuseScore({ mscx: bytes.toString() }, 'id').score
  }
  const xml = file.endsWith('.mxl') ? readMxl(bytes) : bytes.toString()
  return importMusicXml(xml, 'id').score
}

test('no imported measure has a voice of rests with no mark beside another, in any fixture', () => {
  const files = readdirSync(FIXTURES, {
    recursive: true,
    encoding: 'utf8',
  }).filter((file) => /\.(mxl|mscz|mscx|musicxml)$/.test(file))
  assert.notEqual(files.length, 0)
  for (const file of files) {
    const resting = importFixture(file)
      .parts.flatMap(({ staves }) => staves)
      .flatMap(({ measures }) => measures)
      .filter(({ voices }) => voices.length > 1)
      .flatMap(({ voices }) => voices)
      .filter(({ events }) =>
        events.every((event) => event.notes.length === 0 && !hasMarks(event)),
      )
    assert.equal(resting.length, 0, file)
  }
})

test("a guitar's one pitch on two strings is kept twice, and on the same string once", () => {
  const onString = (string: number, fret: number): Event => ({
    duration: { base: 'whole', dots: 0 },
    notes: [{ step: 'A', alter: 0, octave: 3, string, fret }],
  })
  const strings = (first: Event, second: Event) => {
    const score = newScore({
      id: 'test',
      title: 'Test',
      instrument: 'guitar',
      key: { fifths: 0, mode: 'major' },
      time: { beats: 4, beatType: 4 },
      measures: 1,
    })
    const place = { part: 0, staff: 0, measure: 0 }
    staffMeasureAt(score, place).voices = [
      { events: [first] },
      { events: [second] },
    ]
    const { score: one } = joinVoices(score, [place])
    return eventOf(one, 0, 0, 0).notes.map(({ string }) => string)
  }
  assert.deepEqual(strings(onString(3, 2), onString(2, 0)), [3, 2])
  assert.deepEqual(strings(onString(3, 2), onString(3, 2)), [3])
})
