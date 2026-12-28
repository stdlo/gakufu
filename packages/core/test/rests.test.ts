import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  deleteRests,
  halveNotes,
  holdNotes,
  joinVoices,
  newScore,
  staffMeasureAt,
  unevenMeasures,
  type Event,
  type EventRef,
  type MeasureRef,
  type Score,
} from '../src/index.ts'
import { accompaniment, event } from './accompaniment.ts'

const UPPER: MeasureRef = { part: 0, staff: 0, measure: 0 }
const LOWER: MeasureRef = { part: 0, staff: 1, measure: 0 }

// A piano score in 4/4 whose upper staff has these voices in each measure.
function upperStaff(...measures: Event[][][]): Score {
  const score = newScore({
    id: 'test',
    title: 'Test',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: measures.length,
  })
  measures.forEach((voices, index) => {
    const measure = score.parts[0]?.staves[0]?.measures[index]
    if (measure) measure.voices = voices.map((events) => ({ events }))
  })
  return score
}

// The events of one voice as they are written: 'C4 quarter', a chord as
// 'C3+E3+G3 half', a rest as 'r quarter', a dot as '.', a tie to the next
// as '~', and a rest that is not printed in brackets.
function written(score: Score, ref: MeasureRef, voice = 0): string[] {
  const events = staffMeasureAt(score, ref).voices[voice]?.events ?? []
  return events.map((one) => {
    const notes = one.notes.map((note) => `${note.step}${note.octave}`)
    const isTied = one.notes.some((note) => note.tieToNext)
    const text =
      `${notes.join('+') || 'r'} ${one.duration.base}` +
      '.'.repeat(one.duration.dots) +
      (isTied ? '~' : '')
    return one.hidden ? `(${text})` : text
  })
}

function at(ref: MeasureRef, voice: number, ...events: number[]): EventRef[] {
  return events.map((index) => ({ ...ref, voice, event: index }))
}

// Every event of these measures of a staff, as Measures mode selects them.
function everyEvent(score: Score, refs: MeasureRef[]): EventRef[] {
  return refs.flatMap((ref) =>
    staffMeasureAt(score, ref).voices.flatMap((voice, voiceIndex) =>
      voice.events.map((_, index) => ({
        ...ref,
        voice: voiceIndex,
        event: index,
      })),
    ),
  )
}

test('a deleted rest of the first voice is taken into the note before it', () => {
  const score = upperStaff([
    [
      event('C4', 'quarter'),
      event('', 'quarter'),
      event('G4', 'quarter'),
      event('', 'quarter'),
    ],
  ])
  const { score: deleted, kept } = deleteRests(score, at(UPPER, 0, 1))
  assert.deepEqual(written(deleted, UPPER), [
    'C4 half',
    'G4 quarter',
    'r quarter',
  ])
  assert.deepEqual(kept, [])
})

test('the note lasts through a rest between it and the deleted one', () => {
  const score = upperStaff([
    [
      event('C4', 'quarter'),
      event('', 'eighth'),
      event('', 'eighth'),
      event('D4', 'half'),
    ],
  ])
  const { score: deleted } = deleteRests(score, at(UPPER, 0, 2))
  assert.deepEqual(written(deleted, UPPER), ['C4 half', 'D4 half'])
})

test('a note made longer by a rest is dotted where a dot says it, and tied where no one value does', () => {
  const dotted = upperStaff([
    [
      event('C4', 'quarter'),
      event('', 'eighth'),
      event('D4', 'eighth'),
      event('E4', 'half'),
    ],
  ])
  assert.deepEqual(written(deleteRests(dotted, at(UPPER, 0, 1)).score, UPPER), [
    'C4 quarter.',
    'D4 eighth',
    'E4 half',
  ])
  const tied = upperStaff([
    [
      event('C4', 'half'),
      event('', 'eighth'),
      event('D4', 'eighth'),
      event('E4', 'quarter'),
    ],
  ])
  assert.deepEqual(written(deleteRests(tied, at(UPPER, 0, 1)).score, UPPER), [
    'C4 half~',
    'C4 eighth',
    'D4 eighth',
    'E4 quarter',
  ])
})

test('a rest with no note before it in its measure stays, and is said to', () => {
  const score = upperStaff(
    [[event('C4', 'whole')]],
    [[event('', 'quarter'), event('C4', 'quarter'), event('D4', 'half')]],
    [[event('', 'whole')]],
  )
  const starts = { ...UPPER, measure: 1 }
  const first = deleteRests(score, at(starts, 0, 0))
  assert.equal(first.score, score)
  assert.deepEqual(first.kept, [
    { ref: { ...starts, voice: 0, event: 0 }, why: 'starts its measure' },
  ])
  const empty = { ...UPPER, measure: 2 }
  const alone = deleteRests(score, at(empty, 0, 0))
  assert.equal(alone.score, score)
  assert.deepEqual(alone.kept, [
    { ref: { ...empty, voice: 0, event: 0 }, why: 'alone in its measure' },
  ])
})

test('a rest of a triplet stays', () => {
  const triplet = { actual: 3, normal: 2 }
  const inTriplet = (names: string): Event => ({
    ...event(names, 'eighth'),
    duration: { base: 'eighth', dots: 0, tuplet: triplet },
  })
  const score = upperStaff([
    [
      inTriplet('C4'),
      inTriplet(''),
      inTriplet('E4'),
      event('', 'quarter'),
      event('', 'half'),
    ],
  ])
  const { score: deleted, kept } = deleteRests(score, at(UPPER, 0, 1))
  assert.equal(deleted, score)
  assert.deepEqual(kept, [
    { ref: { ...UPPER, voice: 0, event: 1 }, why: 'in a tuplet' },
  ])
})

test('what the note carried stays on it, a hairpin ends with it, and what stood on the rest is counted as removed', () => {
  const sung: Event = {
    ...event('C4', 'quarter'),
    notes: [{ step: 'C', alter: 0, octave: 4, finger: 1 }],
    lyrics: [{ verse: 1, text: 'la' }],
    hairpinStart: 'crescendo',
  }
  const held: Event = {
    ...event('', 'quarter'),
    hairpinEnd: true,
    fermata: true,
  }
  const score = upperStaff([[sung, held, event('D4', 'half')]])
  const { score: deleted, removed } = deleteRests(score, at(UPPER, 0, 1))
  assert.deepEqual(staffMeasureAt(deleted, UPPER).voices[0]?.events, [
    {
      duration: { base: 'half', dots: 0 },
      notes: [{ step: 'C', alter: 0, octave: 4, finger: 1 }],
      lyrics: [{ verse: 1, text: 'la' }],
      hairpinStart: 'crescendo',
      hairpinEnd: true,
    },
    event('D4', 'half'),
  ])
  assert.deepEqual(removed, { fermata: 1 })
})

test('a deleted rest of a second voice is no longer printed, and one at its end is gone', () => {
  const melody = [event('C5', 'whole')]
  const score = upperStaff([
    melody,
    [
      event('', 'quarter'),
      event('E4', 'quarter'),
      event('', 'quarter'),
      event('', 'quarter'),
    ],
  ])
  const first = deleteRests(score, at(UPPER, 1, 0)).score
  assert.deepEqual(written(first, UPPER, 1), [
    '(r quarter)',
    'E4 quarter',
    'r quarter',
    'r quarter',
  ])
  const last = deleteRests(first, at(UPPER, 1, 3)).score
  assert.deepEqual(written(last, UPPER, 1), [
    '(r quarter)',
    'E4 quarter',
    'r quarter',
  ])
  assert.deepEqual(written(last, UPPER, 0), ['C5 whole'])
  assert.deepEqual(unevenMeasures(last), [])
})

test('a second voice left with nothing but rests is gone', () => {
  const score = upperStaff([
    [event('C5', 'whole')],
    [event('', 'half'), event('', 'half')],
  ])
  const { score: deleted } = deleteRests(score, at(UPPER, 1, 0))
  assert.deepEqual(
    staffMeasureAt(deleted, UPPER).voices.map(({ events }) => events.length),
    [1, 0],
  )
})

test('a first voice of nothing but rests is gone when one is deleted, and the second voice is the first', () => {
  const score = accompaniment()
  const { score: deleted, kept } = deleteRests(score, at(UPPER, 0, 2))
  assert.equal(staffMeasureAt(deleted, UPPER).voices.length, 1)
  assert.deepEqual(written(deleted, UPPER), [
    'r quarter',
    'C3+E3+G3 quarter',
    'r quarter',
    'E3+G3+C4 quarter',
  ])
  assert.deepEqual(kept, [])
})

test('a second voice that becomes the first has all its rests printed, to the barline', () => {
  const score = upperStaff([
    [event('', 'whole')],
    [{ ...event('', 'quarter'), hidden: true }, event('E4', 'quarter')],
  ])
  const { score: deleted } = deleteRests(score, at(UPPER, 0, 0))
  assert.deepEqual(written(deleted, UPPER), [
    'r quarter',
    'E4 quarter',
    'r half',
  ])
})

test('holding notes takes each through the rests after it, on both staves, and leaves the rest that starts a measure', () => {
  const score = accompaniment()
  const measures = [1, 2].flatMap((measure) => [
    { ...UPPER, measure },
    { ...LOWER, measure },
  ])
  const {
    score: held,
    held: count,
    removed,
  } = holdNotes(score, everyEvent(score, measures))
  assert.deepEqual(written(held, { ...LOWER, measure: 1 }), [
    'A0 half',
    'E1 half',
  ])
  assert.deepEqual(written(held, { ...UPPER, measure: 1 }), [
    'r quarter',
    'C3+E3+A3 half',
    'E3+A3+C4 quarter',
  ])
  assert.deepEqual(written(held, { ...LOWER, measure: 2 }), [
    'F1 half',
    'C2 half',
  ])
  assert.deepEqual(written(held, { ...LOWER, measure: 3 }), [
    'G1 quarter',
    'r quarter',
    'D2 quarter',
    'r quarter',
  ])
  assert.equal(count, 6)
  assert.deepEqual(removed, {})
})

test('holding one selected note takes it through the rests after it that are not selected', () => {
  const score = upperStaff([
    [event('C4', 'quarter'), event('', 'quarter'), event('', 'half')],
  ])
  const { score: held } = holdNotes(score, at(UPPER, 0, 0))
  assert.deepEqual(written(held, UPPER), ['C4 whole'])
})

test('holding leaves a melody with no rests, and its ties over the barlines, as they were', () => {
  const score = accompaniment()
  const melody = { ...UPPER, measure: 20 }
  const { score: held, held: count } = holdNotes(
    score,
    everyEvent(score, [melody]),
  )
  assert.equal(held, score)
  assert.equal(count, 0)
})

test('a held note of the whole score leaves every measure adding up', () => {
  const score = accompaniment()
  const every = score.measures.flatMap((_, measure) => [
    { ...UPPER, measure },
    { ...LOWER, measure },
  ])
  const { score: held, held: count } = holdNotes(
    score,
    everyEvent(score, every),
  )
  assert.deepEqual(unevenMeasures(held), [])
  // The 29 measures without the melody each have two bass notes and one
  // chord with a rest after them.
  assert.equal(count, 87)
  assert.deepEqual(written(held, { ...LOWER, measure: 36 }), [
    'C1 half',
    'G1 half',
  ])
})

test('halving cuts a plain note to half with a rest after it, which holding undoes', () => {
  const score = accompaniment()
  const measure = { ...LOWER, measure: 1 }
  const held = holdNotes(score, everyEvent(score, [measure])).score
  const { score: halved, halved: count } = halveNotes(
    held,
    everyEvent(held, [measure]),
  )
  assert.deepEqual(written(halved, measure), [
    'A0 quarter',
    'r quarter',
    'E1 quarter',
    'r quarter',
  ])
  assert.equal(count, 2)
  assert.deepEqual(halved, score)
})

test('halving leaves a dotted note and a note tied to the next as they are', () => {
  const dotted: Event = {
    ...event('C4', 'half'),
    duration: { base: 'half', dots: 1 },
  }
  const tied: Event = {
    ...event('D4', 'quarter'),
    notes: [{ step: 'D', alter: 0, octave: 4, tieToNext: true }],
  }
  const score = upperStaff([[dotted, tied]], [[event('D4', 'whole')]])
  const { score: halved, halved: count } = halveNotes(score, at(UPPER, 0, 0, 1))
  assert.equal(halved, score)
  assert.equal(count, 0)
})

test('two voices whose notes never sound together become one voice', () => {
  const score = accompaniment()
  const split = { ...UPPER, measure: 31 }
  const { score: joined, joined: count, apart } = joinVoices(score, [split])
  assert.equal(staffMeasureAt(joined, split).voices.length, 1)
  assert.deepEqual(written(joined, split), [
    'r quarter',
    'B2+D3+G3 quarter',
    'r quarter',
    'D3+G3+B3 quarter',
  ])
  assert.equal(count, 1)
  assert.deepEqual(apart, [])
})

test('notes of two voices that start together and last as long become a chord', () => {
  const score = upperStaff([
    [event('E5', 'half'), event('', 'half')],
    [event('C5', 'half'), event('G4', 'half')],
  ])
  const { score: joined } = joinVoices(score, [UPPER])
  assert.deepEqual(written(joined, UPPER), ['C5+E5 half', 'G4 half'])
})

test('a measure where notes of two voices sound together keeps both, and is named', () => {
  const score = upperStaff(
    [[event('E5', 'whole')], [event('C4', 'quarter'), event('D4', 'quarter')]],
    [
      [event('E5', 'half'), event('', 'half')],
      [event('', 'half'), event('C4', 'half')],
    ],
  )
  const both = [UPPER, { ...UPPER, measure: 1 }]
  const { score: joined, joined: count, apart } = joinVoices(score, both)
  assert.deepEqual(written(joined, UPPER, 0), ['E5 whole'])
  assert.deepEqual(written(joined, UPPER, 1), ['C4 quarter', 'D4 quarter'])
  assert.deepEqual(written(joined, { ...UPPER, measure: 1 }), [
    'E5 half',
    'C4 half',
  ])
  assert.equal(count, 1)
  assert.deepEqual(apart, [{ measure: 0, why: 'sound together' }])
})

test('a slur of the second voice stays where the first has none, and is removed and counted where it has', () => {
  const slurred = (names: string, end: 'slurStart' | 'slurEnd'): Event => ({
    ...event(names, 'quarter'),
    [end]: true,
  })
  const lower = [
    event('', 'half'),
    slurred('C4', 'slurStart'),
    slurred('D4', 'slurEnd'),
  ]
  const free = upperStaff([[event('E5', 'half'), event('', 'half')], lower])
  const kept = joinVoices(free, [UPPER])
  assert.deepEqual(staffMeasureAt(kept.score, UPPER).voices[0]?.events, [
    event('E5', 'half'),
    slurred('C4', 'slurStart'),
    slurred('D4', 'slurEnd'),
  ])
  assert.deepEqual(kept.removed, {})
  const taken = upperStaff([
    [slurred('E5', 'slurStart'), slurred('F5', 'slurEnd'), event('', 'half')],
    lower,
  ])
  const stripped = joinVoices(taken, [UPPER])
  assert.deepEqual(staffMeasureAt(stripped.score, UPPER).voices[0]?.events, [
    slurred('E5', 'slurStart'),
    slurred('F5', 'slurEnd'),
    event('C4', 'quarter'),
    event('D4', 'quarter'),
  ])
  assert.deepEqual(stripped.removed, { slur: 1 })
})
