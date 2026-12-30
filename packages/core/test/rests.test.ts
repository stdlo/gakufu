import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  deleteEvents,
  deleteRests,
  endedVoice,
  halveNotes,
  holdNotes,
  joinVoices,
  newScore,
  staffMeasureAt,
  tupletGroups,
  unevenMeasures,
  type DurationBase,
  type Event,
  type EventRef,
  type MeasureRef,
  type Score,
  type TimeSignature,
} from '../src/index.ts'
import { accompaniment, event } from './accompaniment.ts'

const UPPER: MeasureRef = { part: 0, staff: 0, measure: 0 }
const LOWER: MeasureRef = { part: 0, staff: 1, measure: 0 }

// A piano score in 4/4 whose upper staff has these voices in each measure.
function upperStaff(...measures: Event[][][]): Score {
  return upperStaffIn({ beats: 4, beatType: 4 }, ...measures)
}

function upperStaffIn(time: TimeSignature, ...measures: Event[][][]): Score {
  const score = newScore({
    id: 'test',
    title: 'Test',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time,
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
// as '~', one of a triplet so named, and a rest that is not printed in
// brackets.
function written(score: Score, ref: MeasureRef, voice = 0): string[] {
  const events = staffMeasureAt(score, ref).voices[voice]?.events ?? []
  return events.map((one) => {
    const notes = one.notes.map((note) => `${note.step}${note.octave}`)
    const isTied = one.notes.some((note) => note.tieToNext)
    const text =
      `${notes.join('+') || 'r'} ${one.duration.base}` +
      '.'.repeat(one.duration.dots) +
      (one.duration.tuplet ? ' triplet' : '') +
      (isTied ? '~' : '')
    return one.hidden ? `(${text})` : text
  })
}

// The events of a voice from what `written` says of them.
function read(...all: string[]): Event[] {
  return all.map((one) => {
    const text = one.replace(/[()~]/g, '')
    const [names = '', value = '', triplet] = text.split(' ')
    const plain = event(
      names === 'r' ? '' : names.replaceAll('+', ' '),
      value.replace('.', '') as DurationBase,
    )
    return {
      duration: {
        base: plain.duration.base,
        dots: value.endsWith('.') ? 1 : 0,
        ...(triplet && { tuplet: { actual: 3, normal: 2 } }),
      },
      notes: plain.notes.map((note) =>
        one.includes('~') ? { ...note, tieToNext: true } : note,
      ),
      ...(one.startsWith('(') && { hidden: true }),
    }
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

test('a glissando and a tremolo to a note that a rest now comes before go when a note is halved, and are counted', () => {
  const score = upperStaff(
    [
      [
        { ...event('C5', 'half'), tremoloToNext: 2 },
        { ...event('E5', 'half'), glissando: 'wavy' },
      ],
    ],
    [[event('G5', 'whole')]],
  )
  const { score: halved, removed } = halveNotes(score, at(UPPER, 0, 1))
  assert.deepEqual(staffMeasureAt(halved, UPPER).voices[0]?.events, [
    event('C5', 'half'),
    event('E5', 'quarter'),
    event('', 'quarter'),
  ])
  assert.deepEqual(removed, { tremolo: 1, glissando: 1 })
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
  assert.equal(count.length, 1)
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
  assert.equal(count.length, 1)
  assert.deepEqual(apart, [{ ...UPPER, why: 'sound together' }])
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

test('a held note in compound time is tied where a beat starts', () => {
  const held = (beats: number, ...events: string[]) => {
    const score = upperStaffIn({ beats, beatType: 8 }, [read(...events)])
    return written(holdNotes(score, everyEvent(score, [UPPER])).score, UPPER)
  }
  assert.deepEqual(
    held(6, 'C4 quarter', 'r eighth', 'r eighth', 'D4 quarter'),
    ['C4 quarter.~', 'C4 eighth', 'D4 quarter'],
  )
  assert.deepEqual(held(12, 'C4 quarter.', 'r half.', 'D4 quarter.'), [
    'C4 half.~',
    'C4 quarter.',
    'D4 quarter.',
  ])
})

test('a held note that starts off the beat is tied at the middle of the measure', () => {
  const score = upperStaff([
    read('r eighth', 'C4 quarter', 'r quarter', 'D4 eighth', 'E4 quarter'),
  ])
  const { score: held } = holdNotes(score, at(UPPER, 0, 1))
  assert.deepEqual(written(held, UPPER), [
    'r eighth',
    'C4 quarter.~',
    'C4 eighth',
    'D4 eighth',
    'E4 quarter',
  ])
})

test('a note is held through printed rests only', () => {
  const second = [...read('C4 quarter', 'r eighth', '(r eighth)', 'D4 quarter')]
  const score = upperStaff([read('C5 whole'), second])
  const held = holdNotes(score, at(UPPER, 1, 0, 3))
  assert.equal(held.held, 1)
  assert.deepEqual(written(held.score, UPPER, 1), [
    'C4 quarter.',
    '(r eighth)',
    'D4 quarter',
  ])
})

test('a slur that ended on a rest held through ends on the note', () => {
  const [c, d, silent, e] = read(
    'C4 quarter',
    'D4 quarter',
    'r quarter',
    'E4 quarter',
  )
  assert.ok(c && d && silent && e)
  const score = upperStaff([
    [{ ...c, slurStart: true }, d, { ...silent, slurEnd: true }, e],
  ])
  const { score: held, removed } = holdNotes(score, at(UPPER, 0, 1))
  assert.deepEqual(staffMeasureAt(held, UPPER).voices[0]?.events, [
    { ...c, slurStart: true },
    { ...event('D4', 'half'), slurEnd: true },
    e,
  ])
  assert.deepEqual(removed, {})
})

test('a deleted rest of a second voice leaves its marks nowhere unseen: what ended there ends on the note before, and the rest are counted', () => {
  const [c, silent, d] = read('C4 quarter', 'r quarter', 'D4 half')
  assert.ok(c && silent && d)
  const marked: Event = {
    ...silent,
    hairpinEnd: true,
    dynamic: 'p',
    chordSymbol: 'Am',
    lyrics: [{ verse: 1, text: 'la' }],
    pedalStart: true,
  }
  const score = upperStaff([
    read('C5 whole'),
    [{ ...c, hairpinStart: 'crescendo' }, marked, { ...d, pedalEnd: true }],
  ])
  const { score: deleted, removed } = deleteRests(score, at(UPPER, 1, 1))
  assert.deepEqual(staffMeasureAt(deleted, UPPER).voices[1]?.events, [
    { ...c, hairpinStart: 'crescendo', hairpinEnd: true },
    { duration: silent.duration, notes: [], hidden: true },
    d,
  ])
  assert.deepEqual(removed, {
    dynamic: 1,
    'chord symbol': 1,
    lyric: 1,
    pedal: 1,
  })
})

test('a rest of a triplet stays in a second voice too', () => {
  const second = read(
    'C4 eighth triplet',
    'r eighth triplet',
    'r eighth triplet',
    'r quarter',
    'r half',
  )
  const score = upperStaff([read('r whole'), second])
  const { score: deleted, kept } = deleteRests(score, at(UPPER, 1, 1, 2, 3, 4))
  assert.deepEqual(written(deleted, UPPER, 1), [
    'C4 eighth triplet',
    'r eighth triplet',
    'r eighth triplet',
  ])
  assert.deepEqual(
    kept.map(({ ref, why }) => [ref.event, why]),
    [
      [2, 'in a tuplet'],
      [1, 'in a tuplet'],
    ],
  )
  const alone = deleteRests(deleted, at(UPPER, 0, 0)).score
  assert.deepEqual(written(alone, UPPER), [
    'C4 eighth triplet',
    'r eighth triplet',
    'r eighth triplet',
    'r quarter',
    'r half',
  ])
})

test('a second voice cut short in a triplet fills its measure as the first', () => {
  const score = upperStaff([read('r whole'), read('C4 eighth triplet')])
  const { score: deleted } = deleteRests(score, at(UPPER, 0, 0))
  assert.deepEqual(unevenMeasures(deleted), [])
  assert.deepEqual(written(deleted, UPPER), [
    'C4 eighth triplet',
    'r quarter triplet',
    'r quarter',
    'r half',
  ])
})

test('a first voice of rests stays while the second is tied to a measure with two voices', () => {
  const score = upperStaff(
    [read('r whole'), read('C4 whole~')],
    [read('E5 half', 'F5 half'), read('C4 whole')],
  )
  const { score: deleted, kept } = deleteRests(score, at(UPPER, 0, 0))
  assert.equal(deleted, score)
  assert.deepEqual(kept, [
    {
      ref: { ...UPPER, voice: 0, event: 0 },
      why: 'beside a voice that goes on',
    },
  ])
})

test('a triplet stays whole in one voice, and a measure where a note stands inside one keeps two', () => {
  const triplet = ['r eighth triplet', 'F4 eighth triplet', 'G4 eighth triplet']
  const score = upperStaff(
    [read('C5 quarter', 'r quarter', 'r half'), read('(r half)', ...triplet)],
    [read('C5 eighth', 'r eighth', 'r quarter', 'r half'), read(...triplet)],
  )
  const both = [UPPER, { ...UPPER, measure: 1 }]
  const { score: joined, apart } = joinVoices(score, both)
  assert.deepEqual(written(joined, UPPER), [
    'C5 quarter',
    'r quarter',
    ...triplet,
    'r quarter',
  ])
  assert.deepEqual(apart, [{ ...UPPER, measure: 1, why: 'in a tuplet' }])
})

test('a measure tied to one that keeps two voices keeps them too', () => {
  const score = upperStaff(
    [read('r half', 'r half'), read('r half', 'C4 half~')],
    [read('E5 half', 'F5 half'), read('C4 whole')],
  )
  const both = [UPPER, { ...UPPER, measure: 1 }]
  const { score: joined, apart } = joinVoices(score, both)
  assert.equal(joined, score)
  assert.deepEqual(
    apart.map(({ measure, why }) => [measure, why]),
    [
      [0, 'goes on'],
      [1, 'sound together'],
    ],
  )
})

// The same numbers every run, so that a failure can be run again.
function* numbers(seed: number): Generator<number, never> {
  let state = seed
  for (;;) {
    state = (state * 48271) % 2147483647
    yield state
  }
}

test('no run of these edits leaves a measure uneven, a voice inside a triplet, or a first voice with time unprinted', () => {
  const next = numbers(20)
  const upTo = (count: number) => next.next().value % count
  // Beats of one voice, each a quarter long.
  const beats = [
    ['C4 quarter'],
    ['r quarter'],
    ['(r quarter)'],
    ['D4 eighth', 'r eighth'],
    ['r eighth', 'E4 eighth'],
    ['C4 eighth triplet', 'r eighth triplet', 'r eighth triplet'],
    ['r eighth triplet', 'D4 eighth triplet', 'E4 eighth triplet'],
    ['r eighth triplet', 'r eighth triplet', 'r eighth triplet'],
  ]
  const voice = (isFirst: boolean) =>
    endedVoice(
      Array.from({ length: 4 }, () => beats[upTo(beats.length)] ?? [])
        .flatMap((beat) => read(...beat))
        .map(({ duration, notes, hidden }) =>
          hidden && !isFirst
            ? { duration, notes, hidden }
            : { duration, notes },
        ),
    )
  const edits = [
    (score: Score, refs: EventRef[]) => deleteRests(score, refs).score,
    (score: Score, refs: EventRef[]) => holdNotes(score, refs).score,
    (score: Score, refs: EventRef[]) => halveNotes(score, refs).score,
    (score: Score, refs: EventRef[]) =>
      joinVoices(score, refs.slice(0, 1)).score,
    (score: Score, refs: EventRef[]) => deleteEvents(score, refs.slice(0, 1)),
  ]
  for (let run = 0; run < 1500; run += 1) {
    let score = upperStaff([voice(true), voice(false)])
    for (let step = 0; step < 6; step += 1) {
      const all = everyEvent(score, [UPPER])
      const picked = all.filter(() => upTo(3) > 0)
      if (picked.length > 0) {
        score = edits[upTo(edits.length)]?.(score, picked) ?? score
      }
      const { voices } = staffMeasureAt(score, UPPER)
      const [first, second] = voices.map(({ events }) => events)
      const said = `run ${run}, step ${step}`
      assert.deepEqual(unevenMeasures(score), [], said)
      assert.ok(!first?.some(({ hidden }) => hidden), said)
      assert.deepEqual(endedVoice(second ?? []), second ?? [], said)
      for (const { events } of voices) {
        assert.ok(
          tupletGroups(events).every(({ complete }) => complete),
          said,
        )
      }
    }
  }
})
