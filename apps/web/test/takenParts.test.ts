// What the form for a part as a new score asks and says.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  guitarStudy,
  newScore,
  odeToJoy,
  togglePedal,
  writeEvents,
  type ChordNote,
  type Instrument,
  type Line,
  type Note,
  type Score,
} from '@gakufu/core'
import { countOutOfRange } from '../src/instrument.ts'
import { leftOut, linesFor, nameOfLine, pitchesFor } from '../src/takenParts.ts'

const RIGHT: Line = { part: 0, staff: 0, voice: 0 }
const LEFT: Line = { part: 0, staff: 1, voice: 0 }

function note(step: Note['step'], octave: number): Note {
  return { step, alter: 0, octave }
}

// A measure of quarters for the piano, on one of its staves and in one voice.
function quarters(
  notes: Note[],
  at: { staff: number; voice: number } = { staff: 0, voice: 0 },
  score = newScore({
    id: 'test',
    title: 'Test',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 1,
  }),
): Score {
  return writeEvents(
    score,
    { part: 0, measure: 0, tick: 0, ...at },
    notes.map((one) => ({
      duration: { base: 'quarter', dots: 0 },
      notes: [one],
    })),
  ).score
}

// Each way to write a line, with how many notes are out of range in it.
function ways(
  score: Score,
  line: Line,
  instrument: Instrument,
  chordNote: ChordNote = 'highest',
): [string, number][] {
  return pitchesFor(score, { line, instrument, chordNote }).map((pitched) => {
    const [part] = pitched.score.parts
    assert.ok(part)
    return [pitched.name, countOutOfRange(part)]
  })
}

test('a line that fits the instrument is written as it was, with no other pitch on offer', () => {
  const tune = quarters([note('C', 4), note('G', 4), note('D', 6)])
  assert.deepEqual(ways(tune, RIGHT, 'recorder'), [['As written', 0]])
  assert.deepEqual(ways(odeToJoy(), RIGHT, 'guitar'), [['As written', 0]])
})

test('a left hand is offered to a recorder in the octave that fits, before as it is written', () => {
  const low = quarters(
    [note('C', 3), note('E', 3), note('G', 3), note('C', 4)],
    { staff: 1, voice: 0 },
  )
  assert.deepEqual(ways(low, LEFT, 'recorder'), [
    ['2 octaves up', 0],
    ['As written', 4],
  ])
})

test('a left hand in the bass clef goes to a guitar at the pitch it sounds, where that fits', () => {
  const hand = quarters(
    [note('E', 3), note('A', 3), note('C', 4), note('E', 4)],
    { staff: 1, voice: 0 },
  )
  assert.deepEqual(ways(hand, LEFT, 'guitar'), [['As written', 0]])
  const [asWritten] = pitchesFor(hand, {
    line: LEFT,
    instrument: 'guitar',
    chordNote: 'highest',
  })
  const events =
    asWritten?.score.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events
  assert.deepEqual(
    events?.flatMap(({ notes }) => notes),
    [note('E', 3), note('A', 3), note('C', 4), note('E', 4)],
  )
})

test('a guitar is offered first the octave where each chord has its strings, and counts by them', () => {
  // As written, E2 with G2 and F2 with A2, both notes of the first are on the
  // sixth string alone.
  const close = writeEvents(
    quarters([]),
    { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 },
    [
      [note('E', 3), note('G', 3)],
      [note('F', 3), note('A', 3)],
    ].map((notes) => ({ duration: { base: 'half', dots: 0 }, notes })),
  ).score
  assert.deepEqual(ways(close, RIGHT, 'guitar'), [
    ['Octave up', 0],
    ['As written', 1],
    ['In F major', 0],
  ])
})

test('a line a little too low is offered in a nearer key than the octave that fits', () => {
  // The right hand of “Ode to Joy” goes down to one G3.
  assert.deepEqual(ways(odeToJoy(), RIGHT, 'recorder'), [
    ['Octave up', 0],
    ['As written', 1],
    ['In F major', 0],
  ])
})

test('a line that fits in no octave is offered in the simplest key that leaves fewer notes out', () => {
  // From B3 to C sharp 6 the page has two octaves and a tone, which is all
  // that a soprano recorder has from its C4.
  const wide = quarters([
    note('B', 3),
    note('D', 4),
    note('G', 5),
    { ...note('C', 6), alter: 1 },
  ])
  assert.deepEqual(ways(wide, RIGHT, 'recorder'), [
    ['As written', 1],
    ['In D♭ major', 0],
  ])
  const [, inKey] = pitchesFor(wide, {
    line: RIGHT,
    instrument: 'recorder',
    chordNote: 'highest',
  })
  assert.deepEqual(inKey?.score.measures[0]?.key, { fifths: -5, mode: 'major' })
})

test('a part that stays with its instrument stays at its pitch', () => {
  assert.deepEqual(ways(odeToJoy(), LEFT, 'piano'), [['As written', 0]])
})

test('a piano’s lowest note is not offered to a guitar as written, an octave under what a score holds', () => {
  const lowest = quarters([note('A', 0)])
  assert.deepEqual(
    ways(lowest, RIGHT, 'guitar').map(([name]) => name),
    ['3 octaves up', 'In G major'],
  )
})

test('a hand and a voice are named, and a recorder is offered no two voices', () => {
  const twoVoices = quarters([note('C', 4)], { staff: 0, voice: 1 }, odeToJoy())
  const names = (instrument: Instrument) =>
    linesFor(twoVoices, instrument).map((line) => nameOfLine(twoVoices, line))
  assert.deepEqual(names('recorder'), [
    'Right hand, upper voice',
    'Right hand, lower voice',
    'Left hand',
  ])
  assert.deepEqual(names('guitar'), [
    'Right hand, upper voice',
    'Right hand, lower voice',
    'Right hand, both voices',
    'Left hand',
  ])
})

test('the parts of a score with several are told apart', () => {
  const [part] = odeToJoy().parts
  const [guitar] = guitarStudy().parts
  assert.ok(part && guitar)
  const duet = { ...odeToJoy(), parts: [part, guitar] }
  assert.deepEqual(
    linesFor(duet, 'recorder').map((line) => nameOfLine(duet, line)),
    ['Part 1, right hand', 'Part 1, left hand', 'Part 2'],
  )
  const choice = { line: RIGHT, chordNote: 'highest' } as const
  assert.deepEqual(leftOut(duet, { ...choice, instrument: 'recorder' }), [
    'other parts',
  ])
})

test('two voices that need one string of a guitar at once leave a note out of its range', () => {
  const upper = quarters([note('F', 3)])
  const both = quarters([note('E', 3)], { staff: 0, voice: 1 }, upper)
  assert.deepEqual(ways(both, { part: 0, staff: 0 }, 'guitar'), [
    ['Octave up', 0],
    ['As written', 1],
    ['In F major', 0],
  ])
})

test('what is left behind is named, and only what is there', () => {
  const start = { part: 0, staff: 1, measure: 0, voice: 0, event: 0 }
  const pedalled = togglePedal(odeToJoy(), start, start)
  const choice = { line: LEFT, chordNote: 'highest' } as const
  assert.deepEqual(leftOut(pedalled, { ...choice, instrument: 'recorder' }), [
    'right hand',
    'chord notes',
    'pedal',
  ])
  assert.deepEqual(leftOut(pedalled, { ...choice, instrument: 'piano' }), [
    'right hand',
  ])
  const lower = quarters([note('C', 4)], { staff: 0, voice: 1 }, odeToJoy())
  assert.deepEqual(
    leftOut(lower, { ...choice, line: RIGHT, instrument: 'guitar' }),
    ['left hand', 'lower voice'],
  )
  assert.deepEqual(
    leftOut(quarters([{ ...note('G', 4), finger: 1 }]), {
      ...choice,
      line: RIGHT,
      instrument: 'recorder',
    }),
    ['fingers'],
  )
  const fretted = quarters(
    [{ ...note('G', 4), string: 2, fret: 8 }],
    { staff: 0, voice: 0 },
    guitarStudy(),
  )
  assert.deepEqual(
    leftOut(fretted, { ...choice, line: RIGHT, instrument: 'piano' }),
    ['frets'],
  )
  const bent = quarters(
    [{ ...note('G', 4), bend: { by: 2 } }],
    { staff: 0, voice: 0 },
    guitarStudy(),
  )
  const taken = { ...choice, line: RIGHT }
  assert.ok(
    leftOut(bent, { ...taken, instrument: 'piano' }).includes(
      'slides and bends',
    ),
  )
  assert.deepEqual(leftOut(bent, { ...taken, instrument: 'guitar' }), [])
})
