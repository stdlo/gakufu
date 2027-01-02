import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  addNote,
  alterNotes,
  areOctaveLines,
  deleteMeasures,
  deleteEvents,
  eventAt,
  eventsBetween,
  eventStarts,
  exportMusicXml,
  fewerLedgerLines,
  importMusicXml,
  insertMeasures,
  newScore,
  nextEvent,
  odeToJoy,
  previousEvent,
  repitchNote,
  setChordSymbol,
  setClef,
  setDuration,
  setDurations,
  setFinger,
  setFingerSide,
  setGraceNotes,
  setOrnament,
  setTremoloToNext,
  setTremolo,
  setGlissando,
  setInstrument,
  setLyric,
  setNoteFlag,
  setPickup,
  setPluck,
  setTime,
  octavesAboveWritten,
  settleOctaveLines,
  shiftSteps,
  scoreFromFile,
  scoreToFile,
  staffLine,
  tiedChain,
  toggleArticulation,
  toggleFermata,
  toggleHairpin,
  toggleOctaveLine,
  togglePedal,
  toggleSlur,
  toggleTie,
  transposeEvents,
  transposeScore,
  transposeScoreBy,
  voiceAt,
  writeEvents,
  writtenMeasures,
  type Duration,
  type Event,
  type EventRef,
  type Instrument,
  type Note,
  type OctaveLineKind,
  type Score,
  type StaffMeasure,
  type StaffStretch,
  type Step,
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
  const { score } = setDuration(melody(), FIRST, { base: 'half', dots: 0 })
  assert.deepEqual(pitches(score, 0), ['D4', 'A4', 'A4'])
})

test('a note made shorter leaves a rest behind it', () => {
  const { score } = setDuration(melody(), FIRST, { base: 'eighth', dots: 0 })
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

test('one note of a chord is moved alone, and the others stay whatever it lands on', () => {
  const fSharp4 = { step: 'F', alter: 1, octave: 4 } as const
  const b4 = { step: 'B', alter: 0, octave: 4 } as const
  const chord = addNote(addNote(melody(), FIRST, fSharp4), FIRST, b4)
  assert.deepEqual(pitches(chord, 0), ['D4+F#4+B4', 'E4', 'A4', 'A4'])
  const moved = repitchNote(chord, FIRST, 1, {
    step: 'G',
    alter: 0,
    octave: 4,
  })
  assert.deepEqual(pitches(moved, 0), ['D4+G4+B4', 'E4', 'A4', 'A4'])
  const beside = repitchNote(chord, FIRST, 1, b4)
  assert.deepEqual(pitches(beside, 0), ['D4+B4+B4', 'E4', 'A4', 'A4'])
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

test('a tie into a note moved off its pitch goes, after a measure is put in before both', () => {
  const start = { part: 0, staff: 0, measure: 0, voice: 0, tick: 20160 }
  const half = {
    duration: { base: 'half' as const, dots: 0 as const },
    notes: [{ step: 'G' as const, alter: 0 as const, octave: 4 }],
  }
  const tied = writeEvents(melody(), start, [half]).score
  const from = { ...FIRST, event: 3 }
  const to = { ...FIRST, measure: 1, event: 0 }
  // An edit that leaves the tie has read where its notes are.
  const edited = shiftSteps(tied, [FIRST], 1)
  assert.equal(eventAt(edited, from).notes[0]?.tieToNext, true)
  const later = insertMeasures(edited, 0, 1)
  const moved = shiftSteps(later, [{ ...to, measure: 2 }], 1)
  assert.equal(
    eventAt(moved, { ...from, measure: 1 }).notes[0]?.tieToNext,
    undefined,
  )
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

test('the small notes before a note are transposed with it, and stay when it moves a step', () => {
  const graced = setGraceNotes(
    chord('piano', [{ step: 'C', alter: 0, octave: 4 }]),
    FIRST,
    { pitches: [{ step: 'B', alter: 0, octave: 3 }], slashed: true },
  )
  const tone = { steps: 1, semitones: 2 }
  assert.deepEqual(eventAt(transposeEvents(graced, [FIRST], tone), FIRST), {
    duration: { base: 'half', dots: 0 },
    notes: [{ step: 'D', alter: 0, octave: 4 }],
    grace: { pitches: [{ step: 'C', alter: 1, octave: 4 }], slashed: true },
  })
  assert.deepEqual(eventAt(transposeScore(graced, tone), FIRST).grace, {
    pitches: [{ step: 'C', alter: 1, octave: 4 }],
    slashed: true,
  })
  assert.deepEqual(eventAt(shiftSteps(graced, [FIRST], 1), FIRST).grace, {
    pitches: [{ step: 'B', alter: 0, octave: 3 }],
    slashed: true,
  })
})

test('the accidental over an ornament is transposed as the note it is for', () => {
  const trilled = setOrnament(
    chord('piano', [{ step: 'A', alter: 0, octave: 4 }]),
    [FIRST],
    { kind: 'trill', alter: -1, line: true },
  )
  // The B flat over the A is a C natural over the B.
  const tone = { steps: 1, semitones: 2 }
  assert.deepEqual(eventAt(transposeEvents(trilled, [FIRST], tone), FIRST), {
    duration: { base: 'half', dots: 0 },
    notes: [{ step: 'B', alter: 0, octave: 4 }],
    ornament: { kind: 'trill', alter: 0, line: true },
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
  const { score: long } = setDuration(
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
  const { score } = setDuration(marked, FOURTH, { base: 'half', dots: 0 })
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
  assert.ok(recorder)
  assert.equal(runs(recorder), '<. . .) . . . .')
})

const HALF: Duration = { base: 'half', dots: 0 }

test('several notes take a new length at once, each over the rest after it', () => {
  const rested = deleteEvents(melody(), [
    { ...FIRST, event: 1 },
    { ...FIRST, event: 3 },
  ])
  const all = [0, 1, 2, 3].map((event) => ({ ...FIRST, event }))
  const changed = setDurations(rested, all, () => HALF)
  assert.ok(!('runsOnIn' in changed))
  const { score } = changed
  assert.deepEqual(pitches(score, 0), ['D4', 'A4'])
  assert.equal(eventAt(score, FIRST).duration.base, 'half')
  assert.equal(eventAt(score, { ...FIRST, event: 1 }).duration.base, 'half')
})

test('several notes are not made longer where one would run into the next note, and the measure is named', () => {
  const both = [FIRST, { ...FIRST, event: 1 }]
  assert.deepEqual(
    setDurations(melody(), both, () => HALF),
    { runsOnIn: 0 },
  )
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
const QUARTER = 6720
const UPPER = { part: 0, staff: 0 }
const LOWER = { part: 0, staff: 1 }

function quarterOf(name: string): Event {
  const notes =
    name === 'r'
      ? []
      : [{ step: name[0] as Step, alter: 0 as const, octave: Number(name[1]) }]
  return { duration: { base: 'quarter', dots: 0 }, notes }
}

// A piano score in four-four from each hand's quarter notes, with '|'
// between measures and 'r' for a rest: 'C4 D4 r F4 | G4 r r r'.
function hands(right: string, left: string): Score {
  const empty = newScore({
    id: 'test',
    title: 'Test',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: right.split(' | ').length,
  })
  return [right, left].reduce(
    (score, hand, staff) =>
      writeEvents(
        score,
        { ...FIRST, staff, tick: 0 },
        hand.replaceAll(' |', '').split(' ').map(quarterOf),
      ).score,
    empty,
  )
}

// The quarter of a measure that a stretch starts or ends at.
function quarterAt(measure: number, quarter: number) {
  return { measure, tick: quarter * QUARTER }
}

function stretch(from: [number, number], to: [number, number]): StaffStretch {
  return { from: quarterAt(...from), to: quarterAt(...to) }
}

// Measures of quarter notes as `hands` takes them.
function named(measures: StaffMeasure[]): string {
  return measures
    .map(({ voices }) =>
      (voices[0]?.events ?? [])
        .map(({ notes: [note] }) => (note ? `${note.step}${note.octave}` : 'r'))
        .join(' '),
    )
    .join(' | ')
}

function sounding(score: Score, staff = 0): string {
  return named(score.parts[0]?.staves[staff]?.measures ?? [])
}

// A staff's measures as they are written under its octave lines.
function writtenStaff(score: Score, staff = 0): StaffMeasure[] {
  const lined = score.parts[0]?.staves[staff]
  return lined ? writtenMeasures(lined) : []
}

function written(score: Score, staff = 0): string {
  return named(writtenStaff(score, staff))
}

// A staff's octave lines, each with the measure and quarter it runs from
// and up to, counted from 0: '8va 0:1-1:1'.
function octaveLines(score: Score, staff = 0): string[] {
  return (score.parts[0]?.staves[staff]?.octaveLines ?? []).map(
    ({ kind, from, to }) =>
      `${kind} ${from.measure}:${from.tick / QUARTER}-` +
      `${to.measure}:${to.tick / QUARTER}`,
  )
}

test('an 8va over a stretch of a staff writes the notes that start under it an octave lower, and leaves where they sound', () => {
  const score = hands('C6 D6 E6 F6 | G6 A6 B6 C7', 'r r r r | r r r r')
  const lined = toggleOctaveLine(score, UPPER, stretch([0, 1], [1, 1]), '8va')
  assert.deepEqual(octaveLines(lined), ['8va 0:1-1:1'])
  assert.equal(written(lined), 'C6 D5 E5 F5 | G5 A6 B6 C7')
  assert.equal(sounding(lined), 'C6 D6 E6 F6 | G6 A6 B6 C7')
  assert.equal(written(lined, 1), 'r r r r | r r r r')
})

test('an 8vb writes its notes an octave higher, a 15ma two octaves lower, and a 15mb two octaves higher', () => {
  const score = hands('C4 D4 E4 F4', 'r r r r')
  const under = (kind: OctaveLineKind) =>
    written(toggleOctaveLine(score, UPPER, stretch([0, 0], [0, 2]), kind))
  assert.equal(under('8vb'), 'C5 D5 E4 F4')
  assert.equal(under('15ma'), 'C2 D2 E4 F4')
  assert.equal(under('15mb'), 'C6 D6 E4 F4')
})

test('a line moves the notes of both voices of its staff', () => {
  const score = writeEvents(
    hands('C6 D6 E6 F6', 'r r r r'),
    { ...FIRST, voice: 1, tick: 0 },
    [quarterOf('A5'), quarterOf('B5')],
  ).score
  const lined = toggleOctaveLine(score, UPPER, stretch([0, 0], [0, 4]), '8va')
  const [measure] = writtenStaff(lined)
  assert.deepEqual(
    measure?.voices.map(({ events }) =>
      events.flatMap(({ notes }) => notes.map((note) => note.octave)),
    ),
    [
      [5, 5, 5, 5],
      [4, 4],
    ],
  )
})

test('a line that ends with a measure is said to end where the next starts, and one that ends with the last measure where a measure after it would', () => {
  const score = hands('C6 D6 E6 F6 | G6 A6 B6 C7', 'r r r r | r r r r')
  const first = toggleOctaveLine(score, UPPER, stretch([0, 0], [0, 4]), '8va')
  assert.deepEqual(octaveLines(first), ['8va 0:0-1:0'])
  const second = toggleOctaveLine(score, UPPER, stretch([1, 0], [1, 4]), '8va')
  assert.deepEqual(octaveLines(second), ['8va 1:0-2:0'])
})

test('the same line over the same stretch takes it off, and over a part of it takes that part out', () => {
  const score = hands('C6 D6 E6 F6 | G6 A6 B6 C7', 'r r r r | r r r r')
  const whole = stretch([0, 0], [1, 4])
  const lined = toggleOctaveLine(score, UPPER, whole, '8va')
  assert.deepEqual(toggleOctaveLine(lined, UPPER, whole, '8va'), score)
  const parted = toggleOctaveLine(lined, UPPER, stretch([0, 2], [1, 2]), '8va')
  assert.deepEqual(octaveLines(parted), ['8va 0:0-0:2', '8va 1:2-2:0'])
  assert.equal(written(parted), 'C5 D5 E6 F6 | G6 A6 B5 C6')
})

test('a line of another kind takes the place of what it covers, and two of a kind that meet are one', () => {
  const score = hands('C6 D6 E6 F6 | G6 A6 B6 C7', 'r r r r | r r r r')
  const lined = toggleOctaveLine(score, UPPER, stretch([0, 0], [1, 4]), '8va')
  const cut = toggleOctaveLine(lined, UPPER, stretch([0, 2], [1, 0]), '15ma')
  assert.deepEqual(octaveLines(cut), [
    '8va 0:0-0:2',
    '15ma 0:2-1:0',
    '8va 1:0-2:0',
  ])
  const half = toggleOctaveLine(score, UPPER, stretch([0, 0], [0, 4]), '8va')
  const joined = toggleOctaveLine(half, UPPER, stretch([1, 0], [1, 2]), '8va')
  assert.deepEqual(octaveLines(joined), ['8va 0:0-1:2'])
})

test('a line adds to an octave clef: a soprano recorder’s C6 under an 8va is written where middle C is under a plain treble clef, and a guitar’s low E under an 8vb on its bottom line', () => {
  const one = (instrument: Instrument, name: string, kind: OctaveLineKind) => {
    const empty = newScore({
      id: 'test',
      title: 'Test',
      instrument,
      key: { fifths: 0, mode: 'major' },
      time: { beats: 4, beatType: 4 },
      measures: 1,
    })
    const score = writeEvents(empty, { ...FIRST, tick: 0 }, [
      quarterOf(name),
    ]).score
    const lined = toggleOctaveLine(score, UPPER, stretch([0, 0], [0, 1]), kind)
    return writtenStaff(lined).flatMap(({ clef, voices }) =>
      (voices[0]?.events[0]?.notes ?? []).flatMap((note) => [
        clef,
        note.octave,
        staffLine(clef, note),
      ]),
    )
  }
  // Half spaces below the top line: 10 is the first ledger line under the
  // staff, and 8 its bottom line.
  assert.deepEqual(one('recorder', 'C6', '8va'), ['treble8va', 5, 10])
  assert.deepEqual(one('guitar', 'E2', '8vb'), ['treble8vb', 3, 8])
})

// Where each note of a staff is written, in half spaces under its top
// line. The bottom line is 8, and each ledger line under it 2 more.
function placesOf(score: Score, staff: number): number[] {
  return writtenStaff(score, staff).flatMap(({ clef, voices }) =>
    (voices[0]?.events ?? []).flatMap(({ notes }) =>
      notes.map((note) => staffLine(clef, note)),
    ),
  )
}

test('“Fewer ledger lines” puts a left hand that is written up to six ledger lines under the bass staff under one 8vb, within three', () => {
  const score = hands('r r r r | r r r r', 'B0 D1 F1 A1 | B0 D1 F1 A1')
  // The B is on the sixth ledger line, and the A on the third.
  assert.deepEqual(placesOf(score, 1), [20, 18, 16, 14, 20, 18, 16, 14])
  const fewer = fewerLedgerLines(score, LOWER)
  assert.deepEqual(octaveLines(fewer.score, 1), ['8vb 0:0-2:0'])
  assert.deepEqual(fewer.lines, fewer.score.parts[0]?.staves[1]?.octaveLines)
  assert.equal(written(fewer.score, 1), 'B1 D2 F2 A2 | B1 D2 F2 A2')
  // The B now hangs under the second ledger line, and the A is in the
  // staff.
  assert.deepEqual(placesOf(fewer.score, 1), [13, 11, 9, 7, 13, 11, 9, 7])
  assert.equal(sounding(fewer.score, 1), 'B0 D1 F1 A1 | B0 D1 F1 A1')
})

// The lines “Fewer ledger lines” gives a left hand, or a right hand.
function linesFor(hand: string, staff = 1): string[] {
  const rests = hand.replaceAll(/[A-G]\d/g, 'r')
  const score = staff === 1 ? hands(rests, hand) : hands(hand, rests)
  return octaveLines(fewerLedgerLines(score, { part: 0, staff }).score, staff)
}

test('“Fewer ledger lines” counts each note under the clef it is under, where that changes inside a measure', () => {
  const score = hands('C4 D4 B0 D1 | F1 A1 C4 D4', 'r r r r | r r r r')
  const changed = setClef(score, { ...UPPER, measure: 0 }, 'bass', 2 * 6720)
  const fewer = fewerLedgerLines(changed, UPPER)
  assert.deepEqual(octaveLines(fewer.score), ['8vb 0:2-1:2'])
  assert.deepEqual(fewer.unsuited, [])
  // All under a treble clef, the same notes get no line.
  assert.deepEqual(fewerLedgerLines(score, UPPER).lines, [])
})

test('one stray low note, or two, gets no line and keeps its ledger lines', () => {
  assert.deepEqual(linesFor('C3 E3 B0 G3 | C3 E3 G3 C3'), [])
  assert.deepEqual(linesFor('C3 B0 D1 G3 | C3 E3 G3 C3'), [])
})

test('a line runs from its first note to the end of its last, over the rests between them and not over a rest at either end', () => {
  assert.deepEqual(linesFor('r B0 D1 r | F1 r B0 r'), ['8vb 0:1-1:3'])
})

test('a line goes on over notes that read as well under it, and does not stop and start with each measure', () => {
  assert.deepEqual(linesFor('B0 D1 F1 C3 | E3 B0 D1 F1 | B0 E3 D1 F1'), [
    '8vb 0:0-3:0',
  ])
})

test('measures that read worse under the line end it where they outweigh the low notes after them, and the next run has its own', () => {
  assert.deepEqual(
    linesFor('B0 D1 F1 B0 | C3 E3 G3 C3 | E3 G3 C3 E3 | B0 D1 F1 B0'),
    ['8vb 0:0-1:0', '8vb 3:0-4:0'],
  )
})

test('a note that would be written far over the staff under the line ends it', () => {
  assert.deepEqual(linesFor('B0 D1 F1 B0 | G4 B0 D1 F1'), [
    '8vb 0:0-1:0',
    '8vb 1:1-2:0',
  ])
})

test('a line takes in the notes beside it that hang under the staff too, and not one inside the staff', () => {
  assert.deepEqual(linesFor('C3 A1 B0 D1 | F1 B0 G1 C3'), ['8vb 0:1-1:3'])
})

test('a line ends before notes that climb away from it, and not partway through them', () => {
  // C2, D2, and E2 hang under the staff, but each is a step from the note
  // after it and an octave from the low notes before.
  assert.deepEqual(linesFor('B0 r D1 r | A0 r C1 r | C2 D2 E2 G2'), [
    '8vb 0:0-1:3',
  ])
})

test('a right hand far over the treble staff gets an 8va, and a 15ma only where an 8va leaves more than three ledger lines', () => {
  assert.deepEqual(linesFor('G6 A6 B6 C7 | D7 C7 B6 A6', 0), ['8va 0:0-2:0'])
  assert.deepEqual(linesFor('G7 A7 B7 C8 | C5 C5 C5 C5', 0), ['15ma 0:0-1:0'])
})

test('a long low passage gets its line whatever follows it, and the line ends where it would make more of the notes after it harder to read than it helps', () => {
  const low = Array<string>(4).fill('B0 D1 F1 B0')
  // The E is on the fourth ledger line, and the others are in the staff.
  const mixed = Array<string>(12).fill('E1 C3 E3 G3')
  assert.deepEqual(linesFor([...low, ...mixed].join(' | ')), ['8vb 0:0-4:1'])
})

test('low measures that take turns with measures in the staff are under one line where they are most of the passage, and under none where they are not', () => {
  assert.deepEqual(
    linesFor('B0 D1 F1 B0 | C3 E3 G3 C3 | B0 D1 F1 B0 | C3 E3 G3 C3'),
    ['8vb 0:0-3:0'],
  )
  assert.deepEqual(
    linesFor('B0 D1 r r | C3 E3 G3 C3 | B0 D1 r r | C3 E3 G3 C3'),
    [],
  )
})

test('a line does not run on over a whole measure of silence', () => {
  assert.deepEqual(linesFor('B0 D1 F1 B0 | r r r r | B0 D1 F1 B0'), [
    '8vb 0:0-1:0',
    '8vb 2:0-3:0',
  ])
})

test('low notes on a treble staff get no 8vb and high notes on a bass staff no 8va, and each is named', () => {
  const low = hands('D3 F3 A3 D3 | D3 F3 A3 D3', 'r r r r | r r r r')
  const upper = fewerLedgerLines(low, UPPER)
  assert.equal(upper.score, low)
  assert.deepEqual(upper.lines, [])
  assert.deepEqual(upper.unsuited, ['8vb'])
  const high = hands('r r r r | r r r r', 'B4 D5 B4 D5 | B4 D5 B4 D5')
  const lower = fewerLedgerLines(high, LOWER)
  assert.equal(lower.score, high)
  assert.deepEqual(lower.unsuited, ['8va'])
  // What a staff's clef takes has nothing left to name.
  const suited = hands('r r r r', 'B0 D1 F1 B0')
  assert.deepEqual(fewerLedgerLines(suited, LOWER).unsuited, [])
})

test('“Fewer ledger lines” a second time changes nothing, on 2,000 left hands of eight measures', () => {
  const names = ['B0', 'D1', 'F1', 'A1', 'C2', 'C3', 'E3', 'G3', 'r']
  const next = numbers(7)
  for (let hand = 0; hand < 2000; hand += 1) {
    const left = Array.from({ length: 8 }, () =>
      Array.from({ length: 4 }, () => names[next(names.length)]).join(' '),
    ).join(' | ')
    const score = hands(left.replaceAll(/[A-G]\d/g, 'r'), left)
    const once = fewerLedgerLines(score, LOWER)
    const twice = fewerLedgerLines(once.score, LOWER)
    assert.deepEqual(twice.lines, [], left)
    assert.equal(twice.score, once.score, left)
  }
})

test('a line is held to its notes: from where the first under it starts to where the last ends, and one with no note under it is gone', () => {
  const rests = 'r r r r | r r r r'
  const score = hands('r D6 E6 r | r r r r', rests)
  const wide = toggleOctaveLine(score, UPPER, stretch([0, 0], [1, 2]), '8va')
  assert.deepEqual(octaveLines(wide), ['8va 0:0-1:2'])
  const held = settleOctaveLines(wide)
  assert.deepEqual(octaveLines(held.score), ['8va 0:1-0:3'])
  assert.equal(held.removed, 0)
  // Held already, it is the same score.
  assert.equal(settleOctaveLines(held.score).score, held.score)
  const empty = toggleOctaveLine(score, UPPER, stretch([1, 0], [1, 2]), '8va')
  const gone = settleOctaveLines(empty)
  assert.equal(gone.removed, 1)
  assert.deepEqual(gone.score, score)
})

test('a line ends with its last note, and before a note of the other voice that starts outside it', () => {
  const half = (name: string): Event => ({
    ...quarterOf(name),
    duration: { base: 'half', dots: 0 },
  })
  const upper = writeEvents(
    hands('r r r r', 'r r r r'),
    { ...FIRST, tick: 0 },
    [half('C6'), half('E6')],
  ).score
  const two = writeEvents(upper, { ...FIRST, voice: 1, tick: 0 }, [
    quarterOf('A5'),
    quarterOf('r'),
    quarterOf('A5'),
    quarterOf('A5'),
  ]).score
  const first = toggleOctaveLine(two, UPPER, stretch([0, 0], [0, 1]), '8va')
  // The half note under the line sounds for two quarters.
  assert.deepEqual(octaveLines(settleOctaveLines(first).score), ['8va 0:0-0:2'])
  const later = toggleOctaveLine(two, UPPER, stretch([0, 2], [0, 3]), '8va')
  // The second voice's last quarter starts outside it.
  assert.deepEqual(octaveLines(settleOctaveLines(later).score), ['8va 0:2-0:3'])
})

test('an octave line takes in both notes of a tie, so that no tie goes from a note under it to one that is not', () => {
  const rests = 'r r r r | r r r r'
  const plain = hands('C6 F6 F6 D6 | D6 E6 r r', rests)
  const second = { ...FIRST, event: 1 }
  const fourth = { ...FIRST, event: 3 }
  const score = toggleTie(toggleTie(plain, second), fourth)
  const over = (from: [number, number], to: [number, number]) =>
    toggleOctaveLine(score, UPPER, stretch(from, to), '8va')
  // Put over the first of two tied notes, it runs over the second too.
  assert.deepEqual(octaveLines(over([0, 0], [0, 2])), ['8va 0:0-0:3'])
  // Over the second, it starts with the first.
  assert.deepEqual(octaveLines(over([0, 2], [0, 3])), ['8va 0:1-0:3'])
  // And across the barline.
  assert.deepEqual(octaveLines(over([0, 3], [1, 0])), ['8va 0:3-1:1'])
  // Taken off one of the two, it comes off both.
  const all = over([0, 0], [1, 2])
  const off = toggleOctaveLine(all, UPPER, stretch([0, 2], [0, 3]), '8va')
  assert.deepEqual(octaveLines(off), ['8va 0:0-0:1', '8va 0:3-1:2'])
  // A tie made from the last note under a line takes the line on with it.
  const short = toggleOctaveLine(plain, UPPER, stretch([0, 0], [0, 2]), '8va')
  const tied = settleOctaveLines(toggleTie(short, second))
  assert.deepEqual(octaveLines(tied.score), ['8va 0:0-0:3'])
  assert.equal(settleOctaveLines(tied.score).score, tied.score)
  assert.equal(written(tied.score), 'C5 F5 F5 D6 | D6 E6 r r')
})

test('a tie from the last note under one line to the first under the next puts both notes under the later line', () => {
  const plain = hands('C6 F6 F6 D6', 'r r r r')
  const two = toggleOctaveLine(
    toggleOctaveLine(plain, UPPER, stretch([0, 0], [0, 2]), '8va'),
    UPPER,
    stretch([0, 2], [1, 0]),
    '15ma',
  )
  assert.deepEqual(octaveLines(two), ['8va 0:0-0:2', '15ma 0:2-1:0'])
  const tied = settleOctaveLines(toggleTie(two, { ...FIRST, event: 1 }))
  assert.deepEqual(octaveLines(tied.score), ['8va 0:0-0:1', '15ma 0:1-1:0'])
  assert.equal(tied.removed, 0)
})

test('a pickup that cuts a measure back leaves no line over the time that is gone, and a line up to the new barline ends at it', () => {
  const rests = 'r r r r | r r r r'
  const score = hands('C6 D6 E6 r | C6 D6 E6 F6', rests)
  const third = { ...FIRST, event: 2 }
  const over = toggleOctaveLine(score, UPPER, stretch([0, 2], [0, 3]), '8va')
  const cut = settleOctaveLines(setPickup(deleteEvents(over, [third]), 0, true))
  assert.equal(cut.removed, 1)
  assert.deepEqual(octaveLines(cut.score), [])
  const two = toggleOctaveLine(score, UPPER, stretch([0, 0], [0, 2]), '8va')
  const short = setPickup(deleteEvents(two, [third]), 0, true)
  assert.deepEqual(octaveLines(settleOctaveLines(short).score), ['8va 0:0-1:0'])
})

test('a line that is there already stays, and only the notes under no line are looked at', () => {
  const score = hands('r r r r | r r r r', 'C3 E3 G3 C3 | B0 D1 F1 B0')
  const own = toggleOctaveLine(score, LOWER, stretch([0, 0], [0, 2]), '15mb')
  const fewer = fewerLedgerLines(own, LOWER)
  assert.deepEqual(octaveLines(fewer.score, 1), ['15mb 0:0-0:2', '8vb 1:0-2:0'])
  assert.deepEqual(fewer.lines, [{ kind: '8vb', ...stretch([1, 0], [2, 0]) }])
  const again = fewerLedgerLines(fewer.score, LOWER)
  assert.equal(again.score, fewer.score)
  assert.deepEqual(again.lines, [])
})

test('with a stretch only its notes are looked at', () => {
  const score = hands(
    'r r r r | r r r r | r r r r',
    'B0 D1 F1 B0 | B0 D1 F1 B0 | B0 D1 F1 B0',
  )
  const fewer = fewerLedgerLines(score, LOWER, stretch([1, 0], [2, 0]))
  assert.deepEqual(octaveLines(fewer.score, 1), ['8vb 1:0-2:0'])
})

// The same numbers every run: a small generator of whole numbers below a
// limit.
function numbers(seed: number): (below: number) => number {
  let state = seed
  return (below) => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648
    return Math.floor((state / 2_147_483_648) * below)
  }
}

test('no edit leaves a staff with an octave line that has one end, runs backwards, lies over another, or reaches past its measures', () => {
  const kinds: OctaveLineKind[] = ['8va', '8vb', '15ma', '15mb']
  const names = ['B0', 'D1', 'C3', 'G4', 'C6', 'G6', 'D7', 'r']
  for (let seed = 1; seed <= 40; seed += 1) {
    const next = numbers(seed)
    let score = hands(
      'G6 A6 B6 C7 | D7 C7 B6 A6 | C5 C5 C5 C5 | G6 A6 B6 C7',
      'B0 D1 F1 A1 | C3 C3 C3 C3 | B0 D1 F1 A1 | B0 D1 F1 A1',
    )
    // Up a tone and back by turns, so that no note leaves what a file holds.
    let isUp = false
    for (let step = 0; step < 60; step += 1) {
      const measures = score.measures.length
      const ref = { part: 0, staff: next(2) }
      const measure = next(measures)
      const event = { ...FIRST, staff: ref.staff, measure, event: 0 }
      const from = quarterAt(measure, next(4))
      const to = quarterAt(
        Math.min(measures - 1, measure + next(3)),
        1 + next(4),
      )
      const edits = [
        () =>
          toggleOctaveLine(score, ref, { from, to }, kinds[next(4)] ?? '8va'),
        () => insertMeasures(score, next(measures + 1), 1 + next(2)),
        () =>
          measures > 2 ? deleteMeasures(score, measure, 1 + next(2)) : score,
        () => fewerLedgerLines(score, ref).score,
        () => fewerLedgerLines(score, ref, { from, to }).score,
        () =>
          writeEvents(score, { ...event, tick: 0 }, [
            quarterOf(names[next(names.length)] ?? 'r'),
          ]).score,
        () => deleteEvents(score, [event]),
        () => setDuration(score, event, { base: 'half', dots: 0 }).score,
        () => {
          isUp = !isUp
          return transposeScoreBy(score, isUp ? 2 : -2)
        },
        () => toggleTie(score, event),
        () => setPickup(score, measure, next(2) === 0),
        () => setTime(score, measure, { beats: 3 + next(2), beatType: 4 }),
      ]
      // An edit is settled once, as the editor settles each.
      score = settleOctaveLines(edits[next(edits.length)]?.() ?? score).score
      const where = `seed ${seed}, step ${step}`
      for (const staff of score.parts[0]?.staves ?? []) {
        assert.ok(
          areOctaveLines(staff.octaveLines ?? [], score.measures.length),
          where,
        )
        assert.notDeepEqual(staff.octaveLines, [])
        // Each line starts with a note, so it is over one.
        for (const { from } of staff.octaveLines ?? []) {
          const starts = (staff.measures[from.measure]?.voices ?? []).flatMap(
            (voice) =>
              voice.events.flatMap((held, at) =>
                held.notes.length > 0 ? [eventStarts(voice)[at]] : [],
              ),
          )
          assert.ok(starts.includes(from.tick), where)
        }
        // Both notes of a tie are written at one height.
        staff.measures.forEach((measure, index) => {
          for (const voice of measure.voices) {
            const starts = eventStarts(voice)
            voice.events.forEach((held, at) => {
              if (!held.notes.some((note) => note.tieToNext)) return
              const isLast = at === voice.events.length - 1
              const next = isLast
                ? { measure: index + 1, tick: 0 }
                : { measure: index, tick: starts[at + 1] ?? 0 }
              assert.equal(
                octavesAboveWritten(staff, next),
                octavesAboveWritten(staff, {
                  measure: index,
                  tick: starts[at] ?? 0,
                }),
                where,
              )
            })
          }
        })
      }
      assert.equal(settleOctaveLines(score).score, score, where)
      assert.deepEqual(scoreFromFile(scoreToFile(score), score.id), score)
      const again = importMusicXml(exportMusicXml(score), score.id)
      assert.deepEqual(
        again.score.parts[0]?.staves.map((staff) => staff.octaveLines),
        score.parts[0]?.staves.map((staff) => staff.octaveLines),
        where,
      )
      assert.deepEqual(
        again.report.items.filter(({ what }) => what.includes('ctave')),
        [],
        where,
      )
    }
  }
})

test('a glissando goes with the note it led to, and a tremolo between two notes when they are no longer of one length', () => {
  const at = (event: number) => ({
    part: 0,
    staff: 0,
    measure: 0,
    voice: 0,
    event,
  })
  const marked = setGlissando(
    setTremoloToNext(odeToJoy(), at(0), 3),
    at(2),
    'straight',
  )
  assert.equal(eventAt(marked, at(0)).tremoloToNext, 3)
  assert.equal(eventAt(marked, at(2)).glissando, 'straight')
  const { score: shorter } = setDuration(marked, at(1), {
    base: 'eighth',
    dots: 0,
  })
  assert.equal(eventAt(shorter, at(0)).tremoloToNext, undefined)
  const rested = deleteEvents(marked, [at(3)])
  assert.equal(eventAt(rested, at(2)).glissando, undefined)
  assert.equal(eventAt(rested, at(0)).tremoloToNext, 3)
})

test('a tremolo between two notes takes the place of the strokes on either stem, and is refused where the next note is not of the same length', () => {
  const at = (event: number) => ({
    part: 0,
    staff: 0,
    measure: 0,
    voice: 0,
    event,
  })
  const struck = setTremolo(odeToJoy(), [at(0), at(1)], 2)
  const between = setTremoloToNext(struck, at(0), 1)
  assert.deepEqual(
    [0, 1].map((event) => {
      const { tremolo, tremoloToNext } = eventAt(between, at(event))
      return [tremolo, tremoloToNext]
    }),
    [
      [undefined, 1],
      [undefined, undefined],
    ],
  )
  const { score: uneven } = setDuration(odeToJoy(), at(1), {
    base: 'eighth',
    dots: 0,
  })
  assert.throws(() => setTremoloToNext(uneven, at(0), 1), RangeError)
  const last = { ...at(3), measure: odeToJoy().measures.length - 1 }
  assert.throws(() => setGlissando(odeToJoy(), last, 'straight'), RangeError)
})

test('a note keeps its parentheses, its larger head, and the circle round its finger as it is moved, and the circle goes with the finger', () => {
  const low = [{ at: FIRST, place: 0 }]
  const flags = ['inParentheses', 'broughtOut', 'fingerCircled'] as const
  const marked = flags.reduce(
    (score, flag) => setNoteFlag(score, low, flag, true),
    setFinger(chord('piano', C_AND_E), FIRST, 0, 1),
  )
  const marks = { inParentheses: true, broughtOut: true }
  const circled = { ...marks, finger: 1, fingerCircled: true }
  assert.deepEqual(eventAt(shiftSteps(marked, [FIRST], 1), FIRST).notes, [
    { step: 'D', alter: 0, octave: 4, ...circled },
    { step: 'F', alter: 0, octave: 4 },
  ])
  assert.deepEqual(
    eventAt(setFinger(marked, FIRST, 0, undefined), FIRST).notes[0],
    { step: 'C', alter: 0, octave: 4, ...marks },
  )
  // A note with no finger has no number to circle.
  const high = [{ at: FIRST, place: 1 }]
  assert.equal(setNoteFlag(marked, high, 'fingerCircled', true), marked)
})

test('a note cut by a barline has its parentheses on each piece and its larger head on the first', () => {
  const both = { inParentheses: true, broughtOut: true }
  const c: Note = { step: 'C', alter: 0, octave: 4 }
  const long = writeEvents(chord('piano', []), { ...FIRST, tick: 0 }, [
    { duration: { base: 'half', dots: 0 }, notes: [] },
    { duration: { base: 'whole', dots: 0 }, notes: [{ ...c, ...both }] },
  ]).score
  assert.deepEqual(eventAt(long, { ...FIRST, event: 1 }).notes, [
    { ...c, ...both, tieToNext: true },
  ])
  assert.deepEqual(eventAt(long, { ...FIRST, measure: 1 }).notes, [
    { ...c, inParentheses: true },
  ])
})
