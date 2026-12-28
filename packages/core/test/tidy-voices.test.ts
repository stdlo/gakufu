import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  importMuseScore,
  importMusicXml,
  newScore,
  readMscz,
  readMxl,
  staffMeasureAt,
  tidyVoices,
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

function tidied(score: Score) {
  const result = tidyVoices(score, everyMeasure(score))
  return {
    written: written(result.score),
    tidied: result.tidied.map(({ measure }) => measure),
    left: result.left.map(({ measure }) => measure),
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
  assert.deepEqual(tidied(score), {
    written: [['C D E F'], ['- C - D'], ['C D E F']],
    tidied: [1, 2],
    left: [],
  })
})

test('two voices that both have notes are left, whichever is higher and though they take turns', () => {
  const score = scoreOf(['C C C C', 'G G G G'], ['- - - G', '- E - -'])
  const result = tidyVoices(score, everyMeasure(score))
  assert.equal(result.score, score)
  assert.deepEqual([result.tidied, result.left], [[], []])
})

test('a voice of rests with a mark is left', () => {
  const score = scoreOf(['- - - -', 'C D E F'])
  eventOf(score, 0, 0, 3).fermata = true
  assert.deepEqual(tidied(score), {
    written: written(score),
    tidied: [],
    left: [0],
  })
})

test('measures joined by a slur are tidied together, and the slur goes with its notes', () => {
  const score = scoreOf(
    ['- - - -', 'C D E F'],
    ['- - - -', 'G F E D'],
    ['- - - -', 'C D E F'],
  )
  eventOf(score, 0, 1, 3).slurStart = true
  eventOf(score, 1, 1, 0).slurEnd = true
  const result = tidyVoices(score, everyMeasure(score))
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
  eventOf(score, 1, 1, 3).slurStart = true
  eventOf(score, 2, 1, 0).slurEnd = true
  const { tidied: done, left } = tidied(score)
  assert.deepEqual([done, left], [[0], [1]])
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

test('a score that was just imported has nothing to tidy, in every fixture', () => {
  const files = readdirSync(FIXTURES, {
    recursive: true,
    encoding: 'utf8',
  }).filter((file) => /\.(mxl|mscz|mscx|musicxml)$/.test(file))
  assert.notEqual(files.length, 0)
  for (const file of files) {
    const score = importFixture(file)
    const measures = score.parts.flatMap(({ staves }, part) =>
      staves.flatMap((_, staff) =>
        score.measures.map((_meta, measure) => ({ part, staff, measure })),
      ),
    )
    assert.equal(tidyVoices(score, measures).score, score, file)
  }
})
