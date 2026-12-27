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
  setChordSymbol,
  setDuration,
  setLyric,
  shiftSteps,
  tiedChain,
  toggleArticulation,
  toggleSlur,
  toggleTie,
  transposeEvents,
  transposeScore,
  transposeScoreBy,
  voiceAt,
  writeEvents,
  type EventRef,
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
