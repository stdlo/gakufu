import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  exportMidi,
  exportTakeMidi,
  newScore,
  setDynamic,
  setMeasureMeta,
  setPickup,
  toggleHairpin,
  toggleOctaveLine,
  togglePedal,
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

// The note and pedal messages of a file's last track, each with the ticks
// since the one before: none, or the 6,720 of a quarter note.
function partMessages(bytes: Uint8Array): string[] {
  const hex = Buffer.from(bytes).toString('hex')
  const track = hex.slice(hex.lastIndexOf('4d54726b'))
  const afterProgram = track.slice(track.indexOf('00c0') + 6)
  return afterProgram.match(/(?:00|b440)[89b]0..../g) ?? []
}

test('the pedal is controller 64, down before the notes it holds and lifted after them', () => {
  const piano = newScore({
    id: 'score',
    title: 'Hi',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 3, beatType: 4 },
    measures: 1,
  })
  const lower = { ...START, staff: 1 }
  const at = (event: number) => ({ ...lower, event })
  let score = writeEvents(piano, lower, [
    quarterC(3),
    quarterC(3),
    quarterC(3),
  ]).score
  score = togglePedal(score, at(0), at(1))
  score = togglePedal(score, at(2), at(2))
  assert.deepEqual(partMessages(exportMidi(score)), [
    // Down with the first C.
    '00b0407f',
    '00903050',
    'b440803000',
    '00903050',
    // The retake: the second C ends, the foot lifts and goes down again,
    // and the third C is struck.
    'b440803000',
    '00b04000',
    '00b0407f',
    '00903050',
    'b440803000',
    '00b04000',
  ])
})

test('a note is struck as hard as its dynamic says, and a hairpin between two moves there evenly', () => {
  let score = writeEvents(recorderScore(1), START, [
    quarterC(5),
    quarterC(5),
    quarterC(5),
  ]).score
  const at = (event: number) => ({ ...START, event })
  score = setDynamic(score, at(0), 'p')
  score = setDynamic(score, at(2), 'f')
  score = toggleHairpin(score, at(0), at(1), 'crescendo')
  assert.deepEqual(partMessages(exportMidi(score)), [
    // 49 of 127 for p, 96 for f, and half way between them 72, which is
    // 72.5 rounded down.
    '00904831',
    'b440804800',
    '00904848',
    'b440804800',
    '00904860',
    'b440804800',
  ])
})

test('a rit. is a tempo for each of its steps', () => {
  let score = writeEvents(recorderScore(1), START, [quarterC(5)]).score
  score = setMeasureMeta(score, 0, { tempo: 120, tempoWords: 'rit.' })
  const { tempos } = readMidi(exportMidi(score))
  // Eight steps over the three quarters, from 120 toward 90.
  assert.deepEqual(
    tempos.map(({ tick, microseconds }) => [tick, microseconds]),
    [
      [0, 500000],
      [2520, 516129],
      [5040, 533333],
      [7560, 551724],
      [10080, 571429],
      [12600, 592593],
      [15120, 615385],
      [17640, 640000],
    ],
  )
})

test('a score with octave lines exports the same MIDI file, byte for byte, as without them', () => {
  const empty = newScore({
    id: 'test',
    title: 'Test',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 2,
  })
  const score = writeEvents(
    writeEvents(empty, START, [quarterC(6), quarterC(7), quarterC(6)]).score,
    { ...START, staff: 1 },
    [quarterC(1), quarterC(0), quarterC(1)],
  ).score
  const stretch = {
    from: { measure: 0, tick: 0 },
    to: { measure: 0, tick: 2 * QUARTER },
  }
  let lined = toggleOctaveLine(score, { part: 0, staff: 0 }, stretch, '8va')
  lined = toggleOctaveLine(lined, { part: 0, staff: 1 }, stretch, '8vb')
  assert.notDeepEqual(lined, score)
  assert.deepEqual(exportMidi(lined), exportMidi(score))
  // The first note of each hand is C6 and C1, which are 84 and 24.
  assert.deepEqual(partMessages(exportMidi(lined)).slice(0, 2), [
    '00905450',
    '00901850',
  ])
})

test('a take is written as it was played, with tempos that follow its beats', () => {
  const file = readMidi(
    exportTakeMidi({
      title: 'Whistled',
      instrument: 'recorder',
      key: { fifths: 0, mode: 'major' },
      time: { beats: 4, beatType: 4 },
      grid: 'eighth',
      // The first is played before the first downbeat.
      notes: [
        { midi: 79, start: -0.5, end: 0 },
        { midi: 84, start: 0.01, end: 0.9 },
        { midi: 86, start: 4, end: 6 },
      ],
      tempos: [
        { from: 0, tempo: 120 },
        { from: 4, tempo: 90 },
      ],
    }),
  )
  assert.deepEqual(
    file.lines.flatMap(({ notes }) =>
      notes.map(({ midi, start, end }) => [midi, start, end]),
    ),
    [
      [79, 3.5 * QUARTER, 4 * QUARTER],
      [84, 4 * QUARTER + 67, 4.9 * QUARTER],
      [86, 8 * QUARTER, 10 * QUARTER],
    ],
  )
  assert.deepEqual(
    file.tempos.map(({ tick, microseconds }) => [tick, microseconds]),
    [
      [0, 500_000],
      [8 * QUARTER, 666_667],
    ],
  )
})

test('a take whose first note is a little early starts on the first downbeat', () => {
  const file = readMidi(
    exportTakeMidi({
      title: 'To the click',
      instrument: 'recorder',
      key: { fifths: 0, mode: 'major' },
      time: { beats: 4, beatType: 4 },
      grid: 'eighth',
      notes: [
        { midi: 79, start: -0.04, end: 1 },
        { midi: 81, start: 1, end: 2 },
      ],
      tempos: [{ from: 0, tempo: 120 }],
    }),
  )
  assert.deepEqual(file.lines[0]?.notes, [
    { midi: 79, start: 0, end: QUARTER },
    { midi: 81, start: QUARTER, end: 2 * QUARTER },
  ])
})
