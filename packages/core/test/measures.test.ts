import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  deleteMeasures,
  insertMeasures,
  newScore,
  odeToJoy,
  setClef,
  setKey,
  setMeasureMeta,
  setTime,
  voiceAt,
  type Score,
} from '../src/index.ts'

function waltz(measures: number): Score {
  return newScore({
    id: 'test',
    title: 'Waltz',
    instrument: 'piano',
    key: { fifths: -1, mode: 'major' },
    time: { beats: 3, beatType: 4 },
    measures,
  })
}

test('a new piano score has two staves of rests that fill each measure', () => {
  const score = waltz(4)
  assert.equal(score.measures.length, 4)
  assert.deepEqual(
    score.parts[0]?.staves.map((staff) => staff.measures[0]?.clef),
    ['treble', 'bass'],
  )
  const rests = voiceAt(score, { part: 0, staff: 1, measure: 3, voice: 0 })
  assert.deepEqual(
    rests.events.map((event) => [event.duration.base, event.notes.length]),
    [
      ['half', 0],
      ['quarter', 0],
    ],
  )
})

test('inserted measures take the time and key of the measure before', () => {
  const changed = setTime(waltz(2), 1, { beats: 4, beatType: 4 })
  const score = insertMeasures(changed, 1, 2)
  assert.deepEqual(
    score.measures.map((meta) => meta.time.beats),
    [3, 3, 3, 4],
  )
  assert.equal(score.parts[0]?.staves[1]?.measures.length, 4)
})

test('deleting every measure leaves one empty measure', () => {
  const score = deleteMeasures(odeToJoy(), 0, 16)
  assert.equal(score.measures.length, 1)
  const left = voiceAt(score, { part: 0, staff: 0, measure: 0, voice: 0 })
  assert.deepEqual(
    left.events.map((event) => [event.duration.base, event.notes.length]),
    [['whole', 0]],
  )
})

test('a new key reaches to the next key change and no further', () => {
  const twoKeys = setKey(waltz(6), 4, { fifths: 2, mode: 'major' })
  const score = setKey(twoKeys, 1, { fifths: 3, mode: 'major' })
  assert.deepEqual(
    score.measures.map((meta) => meta.key.fifths),
    [-1, 3, 3, 3, 2, 2],
  )
})

test('a new clef reaches to the end of its staff and leaves the other', () => {
  const score = setClef(waltz(3), { part: 0, staff: 1, measure: 1 }, 'treble')
  assert.deepEqual(
    score.parts[0]?.staves[1]?.measures.map((measure) => measure.clef),
    ['bass', 'treble', 'treble'],
  )
  assert.deepEqual(
    score.parts[0]?.staves[0]?.measures.map((measure) => measure.clef),
    ['treble', 'treble', 'treble'],
  )
})

test('a repeat, an ending, and a tempo are set on a measure and removed', () => {
  const marked = setMeasureMeta(waltz(2), 1, {
    repeatEnd: true,
    ending: [1],
    tempo: 90,
  })
  assert.deepEqual(marked.measures[1], {
    time: { beats: 3, beatType: 4 },
    key: { fifths: -1, mode: 'major' },
    repeatEnd: true,
    ending: [1],
    tempo: 90,
  })
  const cleared = setMeasureMeta(marked, 1, {
    repeatEnd: false,
    ending: undefined,
  })
  assert.deepEqual(cleared.measures[1], {
    time: { beats: 3, beatType: 4 },
    key: { fifths: -1, mode: 'major' },
    tempo: 90,
  })
})
