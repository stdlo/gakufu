import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  newScore,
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
  const { score: after, ...changed } = tidyVoices(score, everyMeasure(score))
  return {
    written: written(after),
    joined: changed.joined.map(({ measure }) => measure),
    changedRound: changed.changedRound.map(({ measure }) => measure),
  }
}

test('notes beside a voice of rests are the one voice, with their own rests', () => {
  const score = scoreOf(['C D E F'], ['- - - -', '- C - D'], ['C D E F'])
  assert.deepEqual(tidied(score), {
    written: [['C D E F'], ['- C - D'], ['C D E F']],
    joined: [1],
    changedRound: [],
  })
})

test('voices that take turns are one', () => {
  assert.deepEqual(tidied(scoreOf(['- - - G', '- E - -'])).written, [
    ['- E - G'],
  ])
})

test('an upper voice that is second becomes the first', () => {
  const score = scoreOf(['C C C C', 'G G G G'], ['D - D D', 'A A A A'])
  assert.deepEqual(tidied(score), {
    written: [
      ['G G G G', 'C C C C'],
      ['A A A A', 'D - D D'],
    ],
    joined: [],
    changedRound: [0, 1],
  })
})

test('voices that cross keep their places', () => {
  const score = scoreOf(['E E E E', 'D F F F'])
  assert.deepEqual(tidied(score).changedRound, [])
})

test('a measure that a slur of the voice runs out of, or a rest with a mark, is left', () => {
  const slurred = scoreOf(['- - - -', 'C D E F'], ['G G G G', 'C C C C'])
  const [first, second] = [0, 1].map(
    (measure) =>
      staffMeasureAt(slurred, { part: 0, staff: 0, measure }).voices[1],
  )
  Object.assign(first?.events[3] ?? {}, { slurStart: true })
  Object.assign(second?.events[0] ?? {}, { slurEnd: true })
  assert.deepEqual(tidied(slurred).joined, [])
  const marked = scoreOf(['- - - -', 'C D E F'])
  const { voices } = staffMeasureAt(marked, { part: 0, staff: 0, measure: 0 })
  Object.assign(voices[0]?.events[0] ?? {}, { fermata: true })
  assert.deepEqual(tidied(marked).joined, [])
})

test('a score with nothing to tidy is the same score', () => {
  const score = scoreOf(['G G G G', 'C C C C'])
  assert.equal(tidyVoices(score, everyMeasure(score)).score, score)
})
