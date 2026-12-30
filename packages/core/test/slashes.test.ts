import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  deleteEvents,
  deleteRests,
  eventAt,
  hasSlashes,
  holdMeasure,
  joinVoices,
  newScore,
  removeSlashes,
  setChordSymbol,
  setDuration,
  setDurations,
  shiftSteps,
  slashBeats,
  slashRhythm,
  staffMeasureAt,
  toggleTie,
  transposeScoreBy,
  unevenMeasures,
  type Event,
  type EventRef,
  type Instrument,
  type Score,
  type Slashed,
  type TimeSignature,
} from '../src/index.ts'
import { event } from './accompaniment.ts'

const FIRST: EventRef = { part: 0, staff: 0, measure: 0, voice: 0, event: 0 }
const COMMON: TimeSignature = { beats: 4, beatType: 4 }

// A score of one staff with these voices in each of its measures.
function staffOf(
  measures: Event[][][],
  time = COMMON,
  instrument: Instrument = 'recorder',
): Score {
  const score = newScore({
    id: 'test',
    title: 'Test',
    instrument,
    key: { fifths: 0, mode: 'major' },
    time,
    measures: measures.length,
  })
  measures.forEach((voices, index) => {
    const measure = score.parts[0]?.staves[0]?.measures[index]
    if (measure) measure.voices = voices.map((events) => ({ events }))
  })
  assert.deepEqual(unevenMeasures(score), [])
  return score
}

// Some events of the first voice of the first measure, by their places.
function refs(...events: number[]): EventRef[] {
  return events.map((at) => ({ ...FIRST, event: at }))
}

// These events with a slash on each beat in place of them.
function slashOnBeats(score: Score, taken: EventRef[]): Slashed {
  const slashed = slashBeats(score, taken)
  assert.ok('score' in slashed)
  return slashed
}

// The events of a voice as they are written: a note as 'C4 quarter', a slash
// on a beat as '/ quarter', one in a rhythm as 'x quarter', and a rest as
// 'r quarter', with a dot as '.' and a tie to the next as '~'.
function written(score: Score, measure = 0, voice = 0): string[] {
  const at = { ...FIRST, measure }
  const events = staffMeasureAt(score, at).voices[voice]?.events ?? []
  return events.map(({ duration, notes, slash, slashTied }) => {
    const heads = notes.map((note) => `${note.step}${note.octave}`).join('+')
    const kind = slash === 'beat' ? '/' : slash === 'rhythm' ? 'x' : 'r'
    const isTied = slashTied ?? notes.some((note) => note.tieToNext)
    const length = duration.base + '.'.repeat(duration.dots)
    return `${heads || kind} ${length}${isTied ? '~' : ''}`
  })
}

const dotted = (one: Event): Event => ({
  ...one,
  duration: { ...one.duration, dots: 1 },
})

test('notes are taken over by a slash on each beat, which keeps the chord’s name, the words, and a dynamic, and says which slur went', () => {
  const score = staffOf([
    [
      [
        { ...event('C4', 'half'), chordSymbol: 'C', slurStart: true },
        { ...event('', 'eighth'), chordSymbol: 'G7' },
        { ...event('D4', 'eighth'), slurEnd: true, articulations: ['accent'] },
        { ...event('E4', 'quarter'), dynamic: 'p' },
      ],
    ],
  ])
  const slashed = slashOnBeats(score, refs(0, 1, 2, 3))
  const quarter = { duration: { base: 'quarter', dots: 0 }, notes: [] }
  assert.deepEqual(staffMeasureAt(slashed.score, FIRST).voices[0]?.events, [
    { ...quarter, chordSymbol: 'C', slash: 'beat' },
    { ...quarter, slash: 'beat' },
    { ...quarter, chordSymbol: 'G7', slash: 'beat' },
    { ...quarter, dynamic: 'p', slash: 'beat' },
  ])
  assert.deepEqual(slashed.removed, { slur: 1 })
})

test('what starts off a beat stays on the slash of that beat', () => {
  const score = staffOf([
    [
      [
        { ...dotted(event('C4', 'quarter')), chordSymbol: 'C' },
        {
          ...event('D4', 'eighth'),
          chordSymbol: 'G',
          words: 'choke',
          dynamic: 'p',
          hairpinStart: 'crescendo',
          lyrics: [{ verse: 1, text: 'one' }],
        },
        { ...event('E4', 'half'), hairpinEnd: true },
      ],
    ],
  ])
  const slashed = slashOnBeats(score, refs(0, 1, 2))
  const slash = { ...event('', 'quarter'), slash: 'beat' }
  assert.deepEqual(staffMeasureAt(slashed.score, FIRST).voices[0]?.events, [
    { ...slash, chordSymbol: 'C' },
    {
      ...slash,
      chordSymbol: 'G',
      words: 'choke',
      dynamic: 'p',
      hairpinStart: 'crescendo',
      lyrics: [{ verse: 1, text: 'one' }],
    },
    slash,
    { ...slash, hairpinEnd: true },
  ])
  assert.deepEqual(slashed.removed, {})
})

test('no slashes go on beats where one has two chord names, words, dynamics, hairpins, or pedal marks, and the measure is named', () => {
  const whole = [event('C4', 'whole')]
  const whyNot = (first: Partial<Event>, second: Partial<Event>) => {
    const eighths = [
      { ...event('C4', 'eighth'), ...first },
      { ...event('D4', 'eighth'), ...second },
    ]
    const long = dotted(event('C4', 'half'))
    const score = staffOf([[whole], [[...eighths, long]]], COMMON, 'piano')
    const inSecond = refs(0, 1, 2).map((ref) => ({ ...ref, measure: 1 }))
    return slashBeats(score, [FIRST, ...inSecond])
  }
  const two = { why: 'two in a beat', measure: 1 }
  assert.deepEqual(whyNot({ chordSymbol: 'C' }, { chordSymbol: 'G' }), {
    ...two,
    mark: 'chordSymbol',
  })
  assert.deepEqual(whyNot({ words: 'let ring' }, { words: 'choke' }), {
    ...two,
    mark: 'words',
  })
  assert.deepEqual(whyNot({ dynamic: 'f' }, { dynamic: 'p' }), {
    ...two,
    mark: 'dynamic',
  })
  assert.deepEqual(
    whyNot({ hairpinEnd: true }, { hairpinStart: 'diminuendo' }),
    { ...two, mark: 'hairpinStart' },
  )
  assert.deepEqual(whyNot({ pedalEnd: true }, { pedalStart: true }), {
    ...two,
    mark: 'pedalStart',
  })
})

test('a slash goes on each dotted beat of 6/8, and only where whole beats are taken', () => {
  const score = staffOf(
    [
      [
        [
          event('C4', 'quarter'),
          event('D4', 'eighth'),
          dotted(event('E4', 'quarter')),
        ],
      ],
    ],
    { beats: 6, beatType: 8 },
  )
  const whole = slashOnBeats(score, refs(0, 1, 2))
  assert.deepEqual(written(whole.score), ['/ quarter.', '/ quarter.'])
  const early = slashOnBeats(score, refs(0, 1))
  assert.deepEqual(written(early.score), ['/ quarter.', 'E4 quarter.'])
  const part = { why: 'part of a beat' }
  assert.deepEqual(slashBeats(score, refs(0)), part)
  assert.deepEqual(slashBeats(score, refs(1, 2)), part)
})

test('one line of slashes takes the place of both voices of a measure, and one voice alone leaves the other', () => {
  const score = staffOf([
    [
      [event('G4', 'half'), event('A4', 'half')],
      [{ ...event('C4', 'half'), chordSymbol: 'Am' }, event('D4', 'half')],
    ],
  ])
  const lower = [0, 1].map((at) => ({ ...FIRST, voice: 1, event: at }))
  const both = slashOnBeats(score, [...refs(0, 1), ...lower])
  assert.equal(staffMeasureAt(both.score, FIRST).voices.length, 1)
  assert.deepEqual(written(both.score), [
    '/ quarter',
    '/ quarter',
    '/ quarter',
    '/ quarter',
  ])
  assert.equal(eventAt(both.score, FIRST).chordSymbol, 'Am')
  const named = (chordSymbol: string) =>
    slashBeats(setChordSymbol(score, FIRST, chordSymbol), [
      ...refs(0, 1),
      ...lower,
    ])
  assert.ok('score' in named('Am'))
  assert.deepEqual(named('C'), {
    why: 'two in a beat',
    measure: 0,
    mark: 'chordSymbol',
  })
  const one = slashOnBeats(score, lower)
  assert.deepEqual(written(one.score), ['G4 half', 'A4 half'])
  assert.equal(written(one.score, 0, 1).length, 4)
})

test('notes become slashes in their own rhythm, tied and accented as they were, and lose what only a note has', () => {
  const [tied] = event('C4', 'quarter').notes
  assert.ok(tied)
  const score = staffOf(
    [
      [
        [
          { ...event('E4', 'eighth'), articulations: ['accent'] },
          event('', 'eighth'),
          { ...event('', 'quarter'), notes: [{ ...tied, tieToNext: true }] },
          event('C4', 'quarter'),
          { ...event('G4', 'quarter'), ornament: { kind: 'trill' } },
        ],
      ],
    ],
    COMMON,
    'piano',
  )
  const { score: slashed } = slashRhythm(score, refs(0, 1, 2, 3, 4))
  assert.deepEqual(written(slashed), [
    'x eighth',
    'r eighth',
    'x quarter~',
    'x quarter',
    'x quarter',
  ])
  assert.deepEqual(eventAt(slashed, FIRST).articulations, ['accent'])
  assert.equal(eventAt(slashed, { ...FIRST, event: 4 }).ornament, undefined)
})

test('rests alone become slashes in their rhythm', () => {
  const score = staffOf([[[event('', 'half'), event('', 'half')]]])
  assert.deepEqual(written(slashRhythm(score, refs(0, 1)).score), [
    'x half',
    'x half',
  ])
})

test('slashes taken off leave rests under the names of their chords', () => {
  const score = staffOf([
    [
      [
        { ...event('C4', 'half'), chordSymbol: 'F', articulations: ['accent'] },
        event('D4', 'half'),
      ],
    ],
  ])
  const { score: slashed } = slashRhythm(score, refs(0, 1))
  assert.equal(hasSlashes(slashed), true)
  const { score: rested } = removeSlashes(slashed, refs(0, 1))
  assert.equal(hasSlashes(rested), false)
  assert.deepEqual(staffMeasureAt(rested, FIRST).voices[0]?.events, [
    { ...event('', 'half'), chordSymbol: 'F' },
    event('', 'half'),
  ])
  assert.deepEqual(written(deleteEvents(slashed, refs(1))), [
    'x half',
    'r half',
  ])
})

test('a slash has no pitch to move, and stays under a chord’s name that does', () => {
  const score = staffOf([
    [[{ ...event('C4', 'half'), chordSymbol: 'C' }, event('C4', 'half')]],
  ])
  const { score: slashed } = slashRhythm(score, refs(0))
  assert.deepEqual(written(shiftSteps(slashed, refs(0, 1), 1)), [
    'x half',
    'D4 half',
  ])
  const higher = transposeScoreBy(slashed, 2)
  assert.deepEqual(written(higher), ['x half', 'D4 half'])
  assert.equal(eventAt(higher, FIRST).chordSymbol, 'D')
})

test('a slash given another length is one in a rhythm, and one cut by a barline is tied over it', () => {
  const whole = [event('C4', 'half'), event('C4', 'half')]
  const score = staffOf([[whole], [whole]])
  const slashed = slashOnBeats(score, refs(0, 1))
  const last = { ...FIRST, event: 3 }
  const long = setDuration(slashed.score, last, { base: 'half', dots: 0 })
  assert.deepEqual(written(long), [
    '/ quarter',
    '/ quarter',
    '/ quarter',
    'x quarter~',
  ])
  assert.deepEqual(written(long, 1), ['x quarter', 'r quarter', 'C4 half'])
})

test('slashes on the beat given the length they have stay on the beat', () => {
  const score = staffOf([[[event('C4', 'half'), event('C4', 'half')]]])
  const { score: slashed } = slashOnBeats(score, refs(0, 1))
  const quarter = { base: 'quarter', dots: 0 } as const
  assert.deepEqual(setDurations(slashed, refs(0, 1, 2, 3), quarter), slashed)
})

test('a slash in a rhythm is tied to a slash after it, and not to a note, and one on a beat is not tied', () => {
  const quarters = ['C4', 'C4', 'C4', 'C4'].map((name) =>
    event(name, 'quarter'),
  )
  const { score } = slashRhythm(staffOf([[quarters]]), refs(0, 1))
  const tied = toggleTie(score, FIRST)
  assert.equal(written(tied)[0], 'x quarter~')
  assert.deepEqual(toggleTie(tied, FIRST), score)
  const beforeNote = { ...FIRST, event: 1 }
  assert.equal(toggleTie(score, beforeNote), score)
  const onBeats = slashOnBeats(staffOf([[quarters]]), refs(0, 1))
  assert.equal(toggleTie(onBeats.score, FIRST), onBeats.score)
})

test('a slash goes on through a rest after it that is deleted, and no other slash or note takes its place in one voice', () => {
  const [half, rest] = [event('C4', 'half'), event('', 'half')]
  const { score } = slashRhythm(staffOf([[[half, rest]]]), refs(0))
  assert.deepEqual(written(deleteRests(score, refs(1)).score), ['x whole'])
  const together = staffOf([
    [
      [half, rest],
      [half, rest],
    ],
  ])
  const mixed = slashRhythm(together, refs(0)).score
  assert.equal(joinVoices(mixed, [FIRST]).score, mixed)
})

test('a measure of slashes under one chord is held for a measure more with the same slashes', () => {
  const chord = { ...event('C4', 'half'), chordSymbol: 'F' }
  const measure = staffOf([[[chord, event('C4', 'half')]]])
  const slashed = slashOnBeats(measure, refs(0, 1))
  const held = holdMeasure(slashed.score, 0)
  assert.equal(held.measures.length, 2)
  assert.deepEqual(written(held, 1), written(held, 0))
  assert.equal(eventAt(held, { ...FIRST, measure: 1 }).chordSymbol, 'F')
})
