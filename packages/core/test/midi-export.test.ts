import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  exportMidi,
  newScore,
  setMeasureMeta,
  setPickup,
  writeEvents,
  type Event,
  type Part,
  type Score,
} from '../src/index.ts'
import { readMidi } from '../src/midi/read.ts'

const QUARTER = 6720

function quarterC(octave: number): Event {
  return {
    duration: { base: 'quarter', dots: 0 },
    notes: [{ step: 'C', alter: 0, octave }],
  }
}

function recorderScore(measures: number): Score {
  return newScore({
    id: 'score',
    title: 'Hi',
    instrument: 'recorder',
    key: { fifths: -1, mode: 'major' },
    time: { beats: 3, beatType: 4 },
    measures,
  })
}

const START = { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 }

test('a small score is written byte for byte as the format says', () => {
  const { score } = writeEvents(recorderScore(1), START, [
    quarterC(5),
    quarterC(5),
  ])
  const bytes = exportMidi(setMeasureMeta(score, 0, { tempo: 100 }))
  const expected = [
    // Format 1, two tracks, 6,720 ticks a quarter.
    '4d546864 00000006 0001 0002 1a40',
    '4d54726b 00000021',
    // The title, three-four, one flat, and 600,000 microseconds a quarter.
    '00 ff0302 4869',
    '00 ff5804 03021808',
    '00 ff5902 ff00',
    '00 ff5103 0927c0',
    '819d40 ff2f00',
    '4d54726b 0000002e',
    '00 ff0310 536f7072616e6f205265636f72646572',
    '00 c04a',
    // The first C is let go before the second is struck.
    '00 904850',
    'b440 804800',
    '00 904850',
    'b440 804800',
    'b440 ff2f00',
  ]
  assert.equal(
    Buffer.from(bytes).toString('hex'),
    expected.join('').replaceAll(' ', ''),
  )
})

test('a repeat is written out, and goes back to the tempo it began in', () => {
  let score = writeEvents(recorderScore(2), START, [quarterC(5)]).score
  score = setMeasureMeta(score, 0, { tempo: 120, repeatStart: true })
  score = setMeasureMeta(score, 1, { tempo: 60, repeatEnd: true })
  const { lines, tempos } = readMidi(exportMidi(score))
  assert.deepEqual(
    lines[0]?.notes.map(({ start }) => start / QUARTER),
    [0, 6],
  )
  assert.deepEqual(tempos, [
    { tick: 0, microseconds: 500_000 },
    { tick: 3 * QUARTER, microseconds: 1_000_000 },
    { tick: 6 * QUARTER, microseconds: 500_000 },
    { tick: 9 * QUARTER, microseconds: 1_000_000 },
  ])
})

test('a fermata is written as half the tempo for as long as it holds', () => {
  let score = writeEvents(recorderScore(2), START, [
    quarterC(5),
    { ...quarterC(5), fermata: true },
    quarterC(5),
    quarterC(5),
  ]).score
  score = setMeasureMeta(score, 0, { tempo: 120 })
  const { lines, tempos } = readMidi(exportMidi(score))
  assert.deepEqual(
    lines[0]?.notes.map(({ start, end }) => [start / QUARTER, end / QUARTER]),
    [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
    ],
  )
  assert.deepEqual(tempos, [
    { tick: 0, microseconds: 500_000 },
    { tick: QUARTER, microseconds: 1_000_000 },
    { tick: 2 * QUARTER, microseconds: 500_000 },
  ])
})

test('a pickup has a time signature as long as it lasts, so later barlines are in place', () => {
  const { score } = writeEvents(recorderScore(2), START, [quarterC(5)])
  assert.deepEqual(readMidi(exportMidi(setPickup(score, 0, true))).times, [
    { tick: 0, beats: 1, beatType: 4 },
    { tick: QUARTER, beats: 3, beatType: 4 },
  ])
})

test('each part has its own channel and program, and none has the channel of the drums', () => {
  const { score } = writeEvents(recorderScore(1), START, [quarterC(5)])
  const [recorder] = score.parts
  assert.ok(recorder)
  const guitar: Part = { ...recorder, instrument: 'guitar' }
  const piano: Part = { ...recorder, instrument: 'piano' }
  const parts = [piano, guitar, ...Array.from({ length: 9 }, () => recorder)]
  const { lines } = readMidi(exportMidi({ ...score, parts }))
  assert.deepEqual(
    lines.map(({ channel, program }) => [channel, program]),
    [
      [0, 0],
      [1, 24],
      [2, 74],
      [3, 74],
      [4, 74],
      [5, 74],
      [6, 74],
      [7, 74],
      [8, 74],
      [10, 74],
      [11, 74],
    ],
  )
})
