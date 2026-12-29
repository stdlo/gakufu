import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  addNote,
  alterNotes,
  deleteMeasures,
  deleteEvents,
  eventAt,
  eventsBetween,
  newScore,
  nextEvent,
  odeToJoy,
  previousEvent,
  repitchNote,
  setChordSymbol,
  setDuration,
  setDurations,
  setFinger,
  setFingerSide,
  setInstrument,
  setLyric,
  setPluck,
  shiftSteps,
  tiedChain,
  toggleArticulation,
  toggleFermata,
  toggleHairpin,
  togglePedal,
  toggleSlur,
  toggleTie,
  transposeEvents,
  transposeScore,
  transposeScoreBy,
  voiceAt,
  writeEvents,
  type EventRef,
  type Instrument,
  type Note,
  type Score,
} from '../src/index.ts'

const FIRST: EventRef = { part: 0, staff: 0, measure: 0, voice: 0, event: 0 }

// The notes of one measure of one staff, as 'E4' or 'F#4', chords joined
// with '+', rests as 'r'.
function pitches(score: Score, measure: number, staff = 0): string[] {
  return voiceAt(score, { ...FIRST, staff, measure }).events.map(
    (event) =>
      event.notes
        .map((n) => n.step + ['bb', 'b', '', '#', '##'][n.alter + 2] + n.octave)
        .join('+') || 'r',
  )
}

function melody(): Score {
  const empty = newScore({
    id: 'test',
    title: 'Test',
    instrument: 'recorder',
    key: { fifths: 2, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 2,
  })
  const quarter = (step: 'D' | 'E' | 'A', octave = 4) => ({
    duration: { base: 'quarter' as const, dots: 0 as const },
    notes: [{ step, alter: 0 as const, octave }],
  })
  return writeEvents(
    empty,
    { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 },
    [quarter('D'), quarter('E'), quarter('A'), quarter('A'), quarter('D', 5)],
  ).score
}

test('a deleted note becomes a rest of the same length', () => {
  const score = deleteEvents(melody(), [{ ...FIRST, event: 1 }])
  assert.deepEqual(pitches(score, 0), ['D4', 'r', 'A4', 'A4'])
  assert.equal(eventAt(score, { ...FIRST, event: 1 }).duration.base, 'quarter')
})

test('a note made longer takes the place of the notes after it', () => {
  const score = setDuration(melody(), FIRST, { base: 'half', dots: 0 })
  assert.deepEqual(pitches(score, 0), ['D4', 'A4', 'A4'])
})

test('a note made shorter leaves a rest behind it', () => {
  const score = setDuration(melody(), FIRST, { base: 'eighth', dots: 0 })
  assert.deepEqual(pitches(score, 0), ['D4', 'r', 'E4', 'A4', 'A4'])
})

test('a step up lands on the sharp the key signature has there', () => {
  const score = shiftSteps(melody(), [{ ...FIRST, event: 1 }], 1)
  assert.deepEqual(pitches(score, 0), ['D4', 'F#4', 'A4', 'A4'])
})

test('transposing a selection moves only the selected notes', () => {
  const refs = eventsBetween(melody(), FIRST, { ...FIRST, event: 1 })
  const score = transposeEvents(melody(), refs, { steps: 7, semitones: 12 })
  assert.deepEqual(pitches(score, 0), ['D5', 'E5', 'A4', 'A4'])
})

test('transposing a score moves its notes, chord symbols, and key', () => {
  const labelled = setChordSymbol(odeToJoy(), FIRST, 'C')
  const score = transposeScore(labelled, { steps: 1, semitones: 2 })
  assert.deepEqual(pitches(score, 0), ['F#4', 'F#4', 'G4', 'A4'])
  assert.deepEqual(pitches(score, 0, 1), ['D3+F#3+A3'])
  assert.equal(eventAt(score, FIRST).chordSymbol, 'D')
  assert.deepEqual(score.measures[0]?.key, { fifths: 2, mode: 'major' })
  assert.deepEqual(score.measures[15]?.key, { fifths: 2, mode: 'major' })
})

test('a score in six sharps moved up a tone is written in flats', () => {
  const fSharp = transposeScore(odeToJoy(), { steps: 3, semitones: 6 })
  assert.equal(fSharp.measures[0]?.key.fifths, 6)
  const score = transposeScore(fSharp, { steps: 1, semitones: 2 })
  assert.equal(score.measures[0]?.key.fifths, -4)
  assert.deepEqual(pitches(score, 0), ['C5', 'C5', 'Db5', 'Eb5'])
})

test('a note added to a note makes a chord, lowest first, with no doubles', () => {
  const c4 = { step: 'C', alter: 0, octave: 4 } as const
  const once = addNote(melody(), FIRST, c4)
  const twice = addNote(once, FIRST, c4)
  assert.deepEqual(pitches(twice, 0), ['C4+D4', 'E4', 'A4', 'A4'])
})

test('a tie joins a note to the same pitch after it, and comes off again', () => {
  const third = { ...FIRST, event: 2 }
  const tied = toggleTie(melody(), third)
  assert.equal(eventAt(tied, third).notes[0]?.tieToNext, true)
  const untied = toggleTie(tied, third)
  assert.equal(eventAt(untied, third).notes[0]?.tieToNext, undefined)
})

test('a tie to a different pitch is not made', () => {
  const before = melody()
  assert.equal(toggleTie(before, FIRST), before)
})

test('a tie is not made over time that a second voice leaves empty before the barline', () => {
  const second = { part: 0, staff: 0, measure: 0, voice: 1, tick: 0 }
  const whole = (base: 'whole' | 'half', notes: Note[], hidden?: boolean) => ({
    duration: { base, dots: 0 as const },
    notes,
    ...(hidden && { hidden }),
  })
  const c: Note = { step: 'C', alter: 0, octave: 4 }
  const from = { ...FIRST, voice: 1 }
  const early = writeEvents(melody(), second, [
    whole('half', [c]),
    whole('half', [], true),
    whole('whole', [c]),
  ]).score
  assert.equal(voiceAt(early, from).events.length, 1)
  assert.equal(toggleTie(early, from), early)
  const full = writeEvents(melody(), second, [
    whole('whole', [c]),
    whole('whole', [c]),
  ]).score
  assert.equal(eventAt(toggleTie(full, from), from).notes[0]?.tieToNext, true)
})

test('a pedal cut in two starts again on a printed note, never in time that is not printed', () => {
  const second = { ...FIRST, staff: 1, voice: 1 }
  const quarter = (step?: 'C') => ({
    duration: { base: 'quarter' as const, dots: 0 as const },
    notes: step ? [{ step, alter: 0 as const, octave: 3 }] : [],
    ...(!step && { hidden: true }),
  })
  const gapped = writeEvents(odeToJoy(), { ...second, tick: 0 }, [
    quarter('C'),
    quarter('C'),
    quarter(),
    quarter('C'),
  ]).score
  const over = togglePedal(gapped, second, { ...second, event: 3 })
  // One on the melody's first half takes the place of that much of it.
  const half = togglePedal(over, FIRST, { ...FIRST, event: 1 })
  assert.deepEqual(voiceAt(half, second).events, [
    quarter('C'),
    quarter('C'),
    quarter(),
    { ...quarter('C'), pedalStart: true, pedalEnd: true },
  ])
})

test('an articulation goes on every selected note, then off them all', () => {
  const refs = eventsBetween(melody(), FIRST, { ...FIRST, event: 1 })
  const on = toggleArticulation(melody(), refs, 'staccato')
  assert.deepEqual(eventAt(on, FIRST).articulations, ['staccato'])
  assert.deepEqual(eventAt(on, refs[1] ?? FIRST).articulations, ['staccato'])
  const off = toggleArticulation(on, refs, 'staccato')
  assert.equal(eventAt(off, FIRST).articulations, undefined)
})

test('a typed syllable ending in a hyphen carries on to the next note', () => {
  const first = setLyric(melody(), FIRST, 1, 'glo-')
  const both = setLyric(first, { ...FIRST, event: 1 }, 1, 'ry')
  assert.deepEqual(eventAt(both, FIRST).lyrics, [
    { verse: 1, text: 'glo', hyphenAfter: true },
  ])
  assert.deepEqual(eventAt(both, { ...FIRST, event: 1 }).lyrics, [
    { verse: 1, text: 'ry' },
  ])
})

test('a second verse sits beside the first, and empty text removes one', () => {
  const one = setLyric(melody(), FIRST, 1, 'joy')
  const two = setLyric(one, FIRST, 2, 'peace')
  assert.deepEqual(eventAt(two, FIRST).lyrics, [
    { verse: 1, text: 'joy' },
    { verse: 2, text: 'peace' },
  ])
  const cleared = setLyric(two, FIRST, 1, '')
  assert.deepEqual(eventAt(cleared, FIRST).lyrics, [
    { verse: 2, text: 'peace' },
  ])
})

test('a slur is drawn between two notes and removed the same way', () => {
  const to = { ...FIRST, event: 2 }
  const slurred = toggleSlur(melody(), FIRST, to)
  assert.equal(eventAt(slurred, FIRST).slurStart, true)
  assert.equal(eventAt(slurred, to).slurEnd, true)
  const plain = toggleSlur(slurred, FIRST, to)
  assert.equal(eventAt(plain, FIRST).slurStart, undefined)
  assert.equal(eventAt(plain, to).slurEnd, undefined)
})

test('next and previous cross the barline, and stop at the ends', () => {
  const score = melody()
  const lastOfFirst = { ...FIRST, event: 3 }
  const firstOfSecond = { ...FIRST, measure: 1, event: 0 }
  assert.deepEqual(nextEvent(score, lastOfFirst), firstOfSecond)
  assert.deepEqual(previousEvent(score, firstOfSecond), lastOfFirst)
  assert.equal(previousEvent(score, FIRST), undefined)
})

test('a range runs in score order whichever end it is given first', () => {
  const score = melody()
  const end = { ...FIRST, measure: 1, event: 0 }
  const forward = eventsBetween(score, { ...FIRST, event: 2 }, end)
  const backward = eventsBetween(score, end, { ...FIRST, event: 2 })
  assert.deepEqual(forward, [
    { ...FIRST, event: 2 },
    { ...FIRST, event: 3 },
    end,
  ])
  assert.deepEqual(backward, forward)
})

test('sharpening a note leaves the chord symbol over it alone', () => {
  const labelled = setChordSymbol(melody(), FIRST, 'D')
  const score = alterNotes(labelled, [FIRST], 1)
  assert.deepEqual(pitches(score, 0), ['D#4', 'E4', 'A4', 'A4'])
  assert.equal(eventAt(score, FIRST).chordSymbol, 'D')
})

test('two notes of a chord moved onto one pitch become one note', () => {
  const c4 = { step: 'C', alter: 0, octave: 4 } as const
  const cSharp4 = { step: 'C', alter: 1, octave: 4 } as const
  const cluster = addNote(addNote(melody(), FIRST, c4), FIRST, cSharp4)
  assert.deepEqual(pitches(cluster, 0), ['C4+C#4+D4', 'E4', 'A4', 'A4'])
  const score = shiftSteps(cluster, [FIRST], 1)
  assert.deepEqual(pitches(score, 0), ['D4+E4', 'E4', 'A4', 'A4'])
})

test('one note of a chord is moved alone, and moved onto another becomes one with it', () => {
  const fSharp4 = { step: 'F', alter: 1, octave: 4 } as const
  const b4 = { step: 'B', alter: 0, octave: 4 } as const
  const chord = addNote(addNote(melody(), FIRST, fSharp4), FIRST, b4)
  assert.deepEqual(pitches(chord, 0), ['D4+F#4+B4', 'E4', 'A4', 'A4'])
  const moved = repitchNote(chord, FIRST, 1, () => ({
    step: 'G',
    alter: 0,
    octave: 4,
  }))
  assert.deepEqual(pitches(moved, 0), ['D4+G4+B4', 'E4', 'A4', 'A4'])
  const joined = repitchNote(chord, FIRST, 1, () => b4)
  assert.deepEqual(pitches(joined, 0), ['D4+B4', 'E4', 'A4', 'A4'])
})

test('a score with keys far apart is transposed key by key', () => {
  const flats = transposeScore(odeToJoy(), { steps: 2, semitones: 3 })
  const sixSharps = { fifths: 6, mode: 'major' } as const
  const mixed = {
    ...flats,
    measures: flats.measures.map((meta, index) =>
      index >= 8 ? { ...meta, key: sixSharps } : meta,
    ),
  }
  const score = transposeScore(mixed, { steps: 1, semitones: 1 })
  assert.equal(score.measures[0]?.key.fifths, 4)
  assert.equal(score.measures[8]?.key.fifths, 1)
})

test('a tied note moved off its pitch is no longer tied', () => {
  const third = { ...FIRST, event: 2 }
  const tied = toggleTie(melody(), third)
  const score = shiftSteps(tied, [third], 1)
  assert.deepEqual(pitches(score, 0), ['D4', 'E4', 'B4', 'A4'])
  assert.equal(eventAt(score, third).notes[0]?.tieToNext, undefined)
})

test('a whole score moves by semitones to the simplest key of each stretch', () => {
  const aMajor = transposeScore(odeToJoy(), { steps: 5, semitones: 9 })
  const bMajor = { fifths: 5, mode: 'major' } as const
  const mixed = {
    ...aMajor,
    measures: aMajor.measures.map((meta, index) =>
      index >= 8 ? { ...meta, key: bMajor } : meta,
    ),
  }
  const score = transposeScoreBy(mixed, 2)
  assert.equal(score.measures[0]?.key.fifths, 5)
  assert.equal(score.measures[8]?.key.fifths, -5)
})

test('the pieces of a note cut by a barline are found from any of them', () => {
  const start = { part: 0, staff: 0, measure: 0, voice: 0, tick: 20160 }
  const half = {
    duration: { base: 'half' as const, dots: 0 as const },
    notes: [{ step: 'G' as const, alter: 0 as const, octave: 4 }],
  }
  const score = writeEvents(melody(), start, [half]).score
  const first = { ...FIRST, event: 3 }
  const second = { ...FIRST, measure: 1, event: 0 }
  assert.deepEqual(tiedChain(score, second), [first, second])
  assert.deepEqual(tiedChain(score, first), [first, second])
  assert.deepEqual(tiedChain(score, FIRST), [FIRST])
})

test('a slur across a place where a measure is deleted goes with it', () => {
  const from = { ...FIRST, event: 3 }
  const to = { ...FIRST, measure: 1, event: 0 }
  const slurred = toggleSlur(melody(), from, to)
  const score = deleteMeasures(slurred, 1, 1)
  assert.equal(eventAt(score, from).slurStart, undefined)
})

// Two measures in four-four for an instrument: a half note chord of these
// notes, then rests.
function chord(instrument: Instrument, notes: Note[]): Score {
  const empty = newScore({
    id: 'test',
    title: 'Test',
    instrument,
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 2,
  })
  return writeEvents(empty, { ...FIRST, tick: 0 }, [
    { duration: { base: 'half', dots: 0 }, notes },
  ]).score
}

const C_AND_E: Note[] = [
  { step: 'C', alter: 0, octave: 4 },
  { step: 'E', alter: 0, octave: 4 },
]

test('a finger is set on one note of a chord, changed, and taken off', () => {
  const thumb = setFinger(chord('piano', C_AND_E), FIRST, 0, 1)
  const both = setFinger(thumb, FIRST, 1, 3)
  assert.deepEqual(eventAt(both, FIRST).notes, [
    { step: 'C', alter: 0, octave: 4, finger: 1 },
    { step: 'E', alter: 0, octave: 4, finger: 3 },
  ])
  const changed = setFinger(both, FIRST, 1, 2)
  assert.equal(eventAt(changed, FIRST).notes[1]?.finger, 2)
  const cleared = setFinger(changed, FIRST, 0, undefined)
  assert.deepEqual(eventAt(cleared, FIRST).notes, [
    { step: 'C', alter: 0, octave: 4 },
    { step: 'E', alter: 0, octave: 4, finger: 2 },
  ])
})

test('taking a finger off takes the side it was printed on with it', () => {
  const crossing = chord('piano', [
    { step: 'C', alter: 0, octave: 4, finger: 2, fingerSide: 'below' },
  ])
  assert.deepEqual(
    eventAt(setFinger(crossing, FIRST, 0, undefined), FIRST).notes,
    [{ step: 'C', alter: 0, octave: 4 }],
  )
  const thumbUnder = chord('guitar', [
    { step: 'C', alter: 0, octave: 4, pluck: 'p', pluckSide: 'below' },
  ])
  assert.deepEqual(
    eventAt(setPluck(thumbUnder, FIRST, 0, undefined), FIRST).notes,
    [{ step: 'C', alter: 0, octave: 4 }],
  )
})

test("a finger is put on the side that is not its hand's, and back", () => {
  const thumb = setFinger(chord('piano', C_AND_E), FIRST, 0, 1)
  const crossing = setFingerSide(thumb, FIRST, 0, 'below')
  assert.deepEqual(eventAt(crossing, FIRST).notes, [
    { step: 'C', alter: 0, octave: 4, finger: 1, fingerSide: 'below' },
    { step: 'E', alter: 0, octave: 4 },
  ])
  assert.deepEqual(
    eventAt(setFingerSide(crossing, FIRST, 0, undefined), FIRST).notes,
    eventAt(thumb, FIRST).notes,
  )
  // A note with no finger has nothing to print on a side.
  assert.equal(setFingerSide(thumb, FIRST, 1, 'below'), thumb)
})

test('a note takes only the fingers its instrument has', () => {
  assert.throws(() => setFinger(chord('piano', C_AND_E), FIRST, 0, 0), {
    name: 'RangeError',
    message: 'A piano note has no finger 0',
  })
  assert.throws(() => setFinger(chord('guitar', C_AND_E), FIRST, 0, 5), {
    name: 'RangeError',
    message: 'A guitar note has no finger 5',
  })
  assert.throws(() => setFinger(chord('recorder', C_AND_E), FIRST, 0, 1), {
    name: 'RangeError',
    message: 'A recorder note has no finger 1',
  })
  assert.throws(() => setPluck(chord('piano', C_AND_E), FIRST, 0, 'p'), {
    name: 'RangeError',
    message: 'A piano note is not plucked',
  })
  assert.throws(() => setFinger(chord('piano', C_AND_E), FIRST, 2, 1), {
    name: 'RangeError',
    message: 'The event has no note 2',
  })
})

test("a guitar note takes a fretting finger, an open string's 0, and a plucking finger", () => {
  const open = setFinger(chord('guitar', C_AND_E), FIRST, 0, 0)
  const plucked = setPluck(setPluck(open, FIRST, 0, 'p'), FIRST, 1, 'i')
  assert.deepEqual(eventAt(plucked, FIRST).notes, [
    { step: 'C', alter: 0, octave: 4, finger: 0, pluck: 'p' },
    { step: 'E', alter: 0, octave: 4, pluck: 'i' },
  ])
  assert.deepEqual(
    eventAt(setPluck(plucked, FIRST, 0, undefined), FIRST).notes,
    [
      { step: 'C', alter: 0, octave: 4, finger: 0 },
      { step: 'E', alter: 0, octave: 4, pluck: 'i' },
    ],
  )
})

test('a fermata goes on notes and rests alike, and comes off when all have one', () => {
  const rest: EventRef = { ...FIRST, event: 1 }
  const held = toggleFermata(chord('piano', C_AND_E), [FIRST])
  assert.equal(eventAt(held, FIRST).fermata, true)
  const both = toggleFermata(held, [FIRST, rest])
  assert.deepEqual(
    [eventAt(both, FIRST).fermata, eventAt(both, rest).fermata],
    [true, true],
  )
  const neither = toggleFermata(both, [FIRST, rest])
  assert.deepEqual(
    eventAt(neither, FIRST),
    eventAt(chord('piano', C_AND_E), FIRST),
  )
  assert.deepEqual(eventAt(neither, rest), {
    duration: { base: 'half', dots: 0 },
    notes: [],
  })
})

test('a fermata that comes off takes the side it was printed on with it', () => {
  const start = { ...FIRST, tick: 0 }
  const under = writeEvents(chord('piano', C_AND_E), start, [
    {
      duration: { base: 'half', dots: 0 },
      notes: C_AND_E,
      fermata: true,
      fermataSide: 'below',
    },
  ]).score
  assert.deepEqual(eventAt(toggleFermata(under, [FIRST]), FIRST), {
    duration: { base: 'half', dots: 0 },
    notes: C_AND_E,
  })
})

test('a transposed piano note keeps its finger and its side, and the event its fermata', () => {
  const fingered = toggleFermata(
    chord('piano', [
      { step: 'C', alter: 0, octave: 4, finger: 1 },
      { step: 'E', alter: 0, octave: 4, finger: 3, fingerSide: 'below' },
    ]),
    [FIRST],
  )
  const expected = {
    duration: { base: 'half', dots: 0 },
    notes: [
      { step: 'D', alter: 0, octave: 4, finger: 1 },
      { step: 'F', alter: 1, octave: 4, finger: 3, fingerSide: 'below' },
    ],
    fermata: true,
  }
  const tone = { steps: 1, semitones: 2 }
  assert.deepEqual(eventAt(transposeScore(fingered, tone), FIRST), expected)
  assert.deepEqual(eventAt(transposeScoreBy(fingered, 2), FIRST), expected)
  assert.deepEqual(
    eventAt(transposeEvents(fingered, [FIRST], tone), FIRST),
    expected,
  )
  assert.deepEqual(eventAt(shiftSteps(fingered, [FIRST], 1), FIRST).notes, [
    { step: 'D', alter: 0, octave: 4, finger: 1 },
    { step: 'F', alter: 0, octave: 4, finger: 3, fingerSide: 'below' },
  ])
  assert.deepEqual(eventAt(alterNotes(fingered, [FIRST], 1), FIRST).notes, [
    { step: 'C', alter: 1, octave: 4, finger: 1 },
    { step: 'E', alter: 1, octave: 4, finger: 3, fingerSide: 'below' },
  ])
})

test('a guitar note moved to another pitch loses its fret and the finger that fretted it, and keeps the finger that plucks it', () => {
  const fretted = chord('guitar', [
    {
      step: 'A',
      alter: 0,
      octave: 2,
      string: 5,
      fret: 0,
      finger: 0,
      pluck: 'p',
      pluckSide: 'below',
    },
    {
      step: 'E',
      alter: 0,
      octave: 3,
      string: 4,
      fret: 2,
      finger: 2,
      pluck: 'i',
    },
  ])
  const moved = [
    { step: 'B', alter: 0, octave: 2, pluck: 'p', pluckSide: 'below' },
    { step: 'F', alter: 1, octave: 3, pluck: 'i' },
  ]
  const tone = { steps: 1, semitones: 2 }
  assert.deepEqual(eventAt(transposeScore(fretted, tone), FIRST).notes, moved)
  assert.deepEqual(
    eventAt(transposeEvents(fretted, [FIRST], tone), FIRST).notes,
    moved,
  )
})

test('a deleted event leaves a rest with no finger and no fermata', () => {
  const held = toggleFermata(setFinger(chord('piano', C_AND_E), FIRST, 0, 1), [
    FIRST,
  ])
  assert.deepEqual(eventAt(deleteEvents(held, [FIRST]), FIRST), {
    duration: { base: 'half', dots: 0 },
    notes: [],
  })
})

test('a note cut by a barline is fingered on its first piece and held on its last', () => {
  const held = toggleFermata(setFinger(chord('piano', C_AND_E), FIRST, 0, 1), [
    FIRST,
  ])
  const late = writeEvents(held, { ...FIRST, tick: 0 }, [
    { duration: { base: 'half', dots: 0 }, notes: [] },
    eventAt(held, FIRST),
  ]).score
  const long = setDuration(
    late,
    { ...FIRST, event: 1 },
    {
      base: 'whole',
      dots: 0,
    },
  )
  assert.deepEqual(eventAt(long, { ...FIRST, event: 1 }), {
    duration: { base: 'half', dots: 0 },
    notes: [
      { step: 'C', alter: 0, octave: 4, finger: 1, tieToNext: true },
      { step: 'E', alter: 0, octave: 4, tieToNext: true },
    ],
  })
  assert.deepEqual(eventAt(long, { ...FIRST, measure: 1 }), {
    duration: { base: 'half', dots: 0 },
    notes: C_AND_E,
    fermata: true,
  })
})

// Five quarter notes for an instrument: four in one measure and one in
// the next.
function fiveQuarters(instrument: Instrument): Score {
  const empty = newScore({
    id: 'test',
    title: 'Test',
    instrument,
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 2,
  })
  const quarter = {
    duration: { base: 'quarter' as const, dots: 0 as const },
    notes: [{ step: 'C' as const, alter: 0 as const, octave: 4 }],
  }
  return writeEvents(empty, { ...FIRST, tick: 0 }, Array(5).fill(quarter)).score
}

// Where the hairpins and pedals of a staff's first voice start and end:
// for each event of the two measures '<' or '>' where a hairpin starts,
// 'P' where the pedal goes down, and ')' or '^' after it where one ends.
function runs(score: Score): string {
  return [0, 1]
    .flatMap((measure) => voiceAt(score, { ...FIRST, measure }).events)
    .map(
      (event) =>
        (event.hairpinStart === 'crescendo' ? '<' : '') +
        (event.hairpinStart === 'diminuendo' ? '>' : '') +
        (event.pedalStart ? 'P' : '') +
        '.' +
        (event.hairpinEnd ? ')' : '') +
        (event.pedalEnd ? '^' : ''),
    )
    .join(' ')
}

const SECOND = { ...FIRST, event: 1 }
const THIRD = { ...FIRST, event: 2 }
const FOURTH = { ...FIRST, event: 3 }
const FIFTH = { ...FIRST, measure: 1, event: 0 }

test('a hairpin goes under the events from one to another, across the barline, and comes off the same way', () => {
  const score = toggleHairpin(
    fiveQuarters('recorder'),
    SECOND,
    FIFTH,
    'crescendo',
  )
  assert.equal(runs(score), '. <. . . .) . .')
  assert.equal(
    runs(toggleHairpin(score, SECOND, FIFTH, 'crescendo')),
    '. . . . . . .',
  )
})

test('a hairpin of the other kind over the same events takes the place of the first', () => {
  const louder = toggleHairpin(
    fiveQuarters('recorder'),
    FIRST,
    THIRD,
    'crescendo',
  )
  assert.equal(
    runs(toggleHairpin(louder, FIRST, THIRD, 'diminuendo')),
    '>. . .) . . . .',
  )
})

test('a hairpin put where another lies cuts it short on both sides', () => {
  const long = toggleHairpin(
    fiveQuarters('recorder'),
    FIRST,
    FIFTH,
    'crescendo',
  )
  assert.equal(
    runs(toggleHairpin(long, SECOND, THIRD, 'diminuendo')),
    '<.) >. .) <. .) . .',
  )
})

test('a pedal that starts on the event after another ends is a lift and retake', () => {
  const first = togglePedal(fiveQuarters('piano'), FIRST, SECOND)
  assert.equal(runs(first), 'P. .^ . . . . .')
  assert.equal(runs(togglePedal(first, THIRD, FIFTH)), 'P. .^ P. . .^ . .')
})

test('a pedal put where one is already down lifts it there and takes it again', () => {
  const long = togglePedal(fiveQuarters('piano'), FIRST, FOURTH)
  assert.equal(runs(togglePedal(long, SECOND, THIRD)), 'P.^ P. .^ P.^ . . .')
})

test('a pedal on one event comes off again, and no other instrument takes one', () => {
  const pedalled = togglePedal(fiveQuarters('piano'), SECOND, SECOND)
  assert.equal(runs(pedalled), '. P.^ . . . . .')
  assert.equal(runs(togglePedal(pedalled, SECOND, SECOND)), '. . . . . . .')
  for (const instrument of ['recorder', 'guitar'] as const) {
    assert.throws(() => togglePedal(fiveQuarters(instrument), FIRST, SECOND), {
      message: `A ${instrument} has no sustain pedal`,
    })
  }
})

test('one event under a hairpin or a pedal takes it off whole, as it does a slur', () => {
  const louder = toggleHairpin(fiveQuarters('piano'), FIRST, THIRD, 'crescendo')
  assert.equal(
    runs(toggleHairpin(louder, SECOND, SECOND, 'crescendo')),
    '. . . . . . .',
  )
  // One of the other kind goes there instead.
  assert.equal(
    runs(toggleHairpin(louder, SECOND, SECOND, 'diminuendo')),
    '<.) >.) <.) . . . .',
  )
  const pedalled = togglePedal(fiveQuarters('piano'), FIRST, FIFTH)
  assert.equal(runs(togglePedal(pedalled, THIRD, THIRD)), '. . . . . . .')
})

test('a piano has one pedal: put on one staff it takes the place of the other staff’s, and it comes off from either', () => {
  const lower = { ...FIRST, staff: 1 }
  const upperRuns = (score: Score) => runs(score)
  const lowerPedal = ({ parts }: Score) =>
    (parts[0]?.staves[1]?.measures ?? []).flatMap(({ voices }) =>
      (voices[0]?.events ?? []).map(({ pedalStart, pedalEnd }) =>
        [pedalStart && 'P', pedalEnd && '^'].filter(Boolean).join(''),
      ),
    )
  // The lower staff has a whole measure's rest in each measure.
  const below = togglePedal(fiveQuarters('piano'), lower, lower)
  assert.deepEqual(lowerPedal(below), ['P^', ''])
  const off = togglePedal(below, FIRST, FOURTH)
  assert.deepEqual(lowerPedal(off), ['', ''])
  assert.equal(upperRuns(off), '. . . . . . .')
  const above = togglePedal(below, FIRST, SECOND)
  assert.deepEqual(lowerPedal(above), ['', ''])
  assert.equal(upperRuns(above), 'P. .^ . . . . .')
})

test('a deleted event takes the hairpin and the pedal that started or ended on it', () => {
  const marked = togglePedal(
    toggleHairpin(fiveQuarters('piano'), FIRST, SECOND, 'crescendo'),
    THIRD,
    FOURTH,
  )
  assert.equal(runs(marked), '<. .) P. .^ . . .')
  assert.equal(runs(deleteEvents(marked, [SECOND, THIRD])), '. . . . . . .')
})

test('a note cut by a barline starts its hairpin and pedal on its first piece and ends them on its last', () => {
  const marked = togglePedal(
    toggleHairpin(fiveQuarters('piano'), FOURTH, FOURTH, 'diminuendo'),
    FOURTH,
    FOURTH,
  )
  const score = setDuration(marked, FOURTH, { base: 'half', dots: 0 })
  assert.equal(runs(score), '. . . >P. .)^ . .')
})

test('a transposed score keeps its hairpins and pedals where they were', () => {
  const marked = togglePedal(
    toggleHairpin(fiveQuarters('piano'), FIRST, THIRD, 'crescendo'),
    SECOND,
    FIFTH,
  )
  const moved = transposeScoreBy(marked, 2)
  assert.deepEqual(pitches(moved, 0), ['D4', 'D4', 'D4', 'D4'])
  assert.equal(runs(moved), '<. P. .) . .^ . .')
})

test('a piano part that becomes a recorder keeps its hairpins and loses its pedal', () => {
  const marked = togglePedal(
    toggleHairpin(fiveQuarters('piano'), FIRST, THIRD, 'crescendo'),
    SECOND,
    FIFTH,
  )
  const recorder = setInstrument(marked, 0, 'recorder')
  assert.ok(typeof recorder !== 'string')
  assert.equal(runs(recorder), '<. . .) . . . .')
})

test('several notes take a new length at once, each over the rest after it', () => {
  const rested = deleteEvents(melody(), [
    { ...FIRST, event: 1 },
    { ...FIRST, event: 3 },
  ])
  const all = [0, 1, 2, 3].map((event) => ({ ...FIRST, event }))
  const score = setDurations(rested, all, { base: 'half', dots: 0 })
  assert.ok(!('runsOnIn' in score))
  assert.deepEqual(pitches(score, 0), ['D4', 'A4'])
  assert.equal(eventAt(score, FIRST).duration.base, 'half')
  assert.equal(eventAt(score, { ...FIRST, event: 1 }).duration.base, 'half')
})

test('several notes are not made longer where one would run into the next note, and the measure is named', () => {
  const both = [FIRST, { ...FIRST, event: 1 }]
  assert.deepEqual(setDurations(melody(), both, { base: 'half', dots: 0 }), {
    runsOnIn: 0,
  })
})

test('a deleted note beside a rest that is not printed leaves that rest unprinted', () => {
  const gapped = writeEvents(
    melody(),
    { part: 0, staff: 0, measure: 0, voice: 1, tick: 0 },
    [
      { duration: { base: 'quarter', dots: 0 }, notes: [], hidden: true },
      {
        duration: { base: 'quarter', dots: 0 },
        notes: [{ step: 'D', alter: 0, octave: 4 }],
      },
    ],
  ).score
  const second = { ...FIRST, voice: 1 }
  const score = deleteEvents(gapped, [second, { ...second, event: 1 }])
  assert.deepEqual(
    voiceAt(score, second).events.map((event) => event.hidden === true),
    [true, false, false],
  )
})
