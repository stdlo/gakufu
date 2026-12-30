import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  NO_SHARPS_OR_FLATS,
  pitchAtStaffLine,
  pitchFromMidi,
  placesTogether,
  staffLine,
  STANDARD_GUITAR_TUNING,
  tabPositions,
  type Note,
} from '../src/index.ts'

const C_MAJOR = { fifths: 0, mode: 'major' } as const
const A_MAJOR = { fifths: 3, mode: 'major' } as const

test('a pitch has its line on each clef, counted down from the top line', () => {
  assert.equal(staffLine('treble', { step: 'F', octave: 5 }), 0)
  assert.equal(staffLine('treble', { step: 'E', octave: 4 }), 8)
  assert.equal(staffLine('treble', { step: 'C', octave: 4 }), 10)
  assert.equal(staffLine('bass', { step: 'C', octave: 4 }), -2)
  assert.equal(staffLine('treble8vb', { step: 'E', octave: 3 }), 8)
  assert.equal(staffLine('treble8va', { step: 'E', octave: 5 }), 8)
})

test('a place on the staff names the pitch its key has there', () => {
  assert.deepEqual(pitchAtStaffLine('treble', 8, C_MAJOR), {
    step: 'E',
    alter: 0,
    octave: 4,
  })
  assert.deepEqual(pitchAtStaffLine('treble', 0, A_MAJOR), {
    step: 'F',
    alter: 1,
    octave: 5,
  })
  assert.deepEqual(pitchAtStaffLine('bass', -2, C_MAJOR), {
    step: 'C',
    alter: 0,
    octave: 4,
  })
})

test('a note with no place on the neck takes the lowest fret that is free', () => {
  const e4 = { step: 'E', alter: 0, octave: 4 } as const
  const c4 = { step: 'C', alter: 0, octave: 4 } as const
  assert.deepEqual(tabPositions([c4, e4], STANDARD_GUITAR_TUNING), [
    { string: 2, fret: 1 },
    { string: 1, fret: 0 },
  ])
})

test('a note keeps the place it carries, and others stay off its string', () => {
  const e4OnSecond = {
    step: 'E',
    alter: 0,
    octave: 4,
    string: 2,
    fret: 5,
  } as const
  const b3 = { step: 'B', alter: 0, octave: 3 } as const
  assert.deepEqual(tabPositions([b3, e4OnSecond], STANDARD_GUITAR_TUNING), [
    { string: 3, fret: 4 },
    { string: 2, fret: 5 },
  ])
})

// The fret of each string for notes struck together, the lowest string first.
function fretsFor(midis: number[]): string {
  const places = tabPositions(
    midis.map((midi) => pitchFromMidi(midi, NO_SHARPS_OR_FLATS)),
    STANDARD_GUITAR_TUNING,
  )
  return [6, 5, 4, 3, 2, 1]
    .map((string) => places.find((place) => place?.string === string)?.fret)
    .map((fret) => fret ?? 'x')
    .join(' ')
}

test('notes struck together with no places are where one hand holds them, lowest on the neck', () => {
  const chords: [name: string, midis: number[], frets: string][] = [
    ['C', [60, 64, 67], 'x x x 5 5 3'],
    ['F', [65, 69, 72], 'x x x 10 10 8'],
    ['G', [67, 71, 74], 'x x x 12 12 10'],
    ['Am', [57, 60, 64], 'x x x 2 1 0'],
    ['Dm', [62, 65, 69], 'x x x 7 6 5'],
    ['C, four notes', [60, 64, 67, 72], 'x x 10 9 8 8'],
    ['B7, at a stretch', [59, 63, 66, 69], 'x x 9 8 7 5'],
    ['C on five strings', [48, 52, 55, 60, 64], 'x 3 2 0 1 0'],
    ['F with a barre', [41, 48, 53, 57, 60, 65], '1 3 3 2 1 1'],
    ['B on strings side by side', [51, 54, 59], 'x 6 4 4 x x'],
  ]
  for (const [name, midis, frets] of chords) {
    assert.equal(fretsFor(midis), frets, name)
  }
})

test('notes that no hand can hold together are as close together as they can be', () => {
  assert.equal(fretsFor([47, 51, 54, 57]), '7 6 4 2 x x')
  assert.equal(fretsFor([41, 88]), '1 x x x x 24')
})

test('a note with no place goes near the one that another of its chord carries', () => {
  const c4 = { step: 'C', alter: 0, octave: 4, string: 4, fret: 10 } as const
  const e4 = { step: 'E', alter: 0, octave: 4 } as const
  const c5 = { step: 'C', alter: 0, octave: 5 } as const
  assert.deepEqual(tabPositions([c4, e4, c5], STANDARD_GUITAR_TUNING), [
    { string: 4, fret: 10 },
    { string: 3, fret: 9 },
    { string: 1, fret: 8 },
  ])
})

test('a note below the lowest string has no place', () => {
  const c2 = { step: 'C', alter: 0, octave: 2 } as const
  assert.deepEqual(tabPositions([c2], STANDARD_GUITAR_TUNING), [undefined])
})

test('a note past the last fret has no place, wherever the capo is', () => {
  const e6 = { step: 'E', alter: 0, octave: 6 } as const
  const f6 = { step: 'F', alter: 0, octave: 6 } as const
  assert.deepEqual(tabPositions([e6], STANDARD_GUITAR_TUNING), [
    { string: 1, fret: 24 },
  ])
  assert.deepEqual(tabPositions([f6], STANDARD_GUITAR_TUNING), [undefined])
  assert.deepEqual(tabPositions([f6], STANDARD_GUITAR_TUNING, 2), [undefined])
})

// Notes by their numbers, some of them with a place of their own.
function notesOf(...midis: (number | [number, Partial<Note>])[]): Note[] {
  return midis.map((one) => {
    const [midi, place] = Array.isArray(one) ? one : [one, {}]
    return { ...pitchFromMidi(midi, NO_SHARPS_OR_FLATS), ...place }
  })
}

test('notes that two voices strike together are placed as one hand holds them, and each voice alone where it lies lowest', () => {
  const neck = { tuning: STANDARD_GUITAR_TUNING, capo: 0 }
  // B3 and C4, which are lowest on one string, and there each in its own voice.
  assert.deepEqual(placesTogether([notesOf(60), []], neck), [
    [{ string: 2, fret: 1 }],
    [],
  ])
  assert.deepEqual(placesTogether([notesOf(60), notesOf(59)], neck), [
    [{ string: 2, fret: 1 }],
    [{ string: 3, fret: 4 }],
  ])
  // One voice's own place is kept, and the other's note is near it.
  const own = { string: 3, fret: 5 }
  assert.deepEqual(placesTogether([notesOf([60, own]), notesOf(64)], neck), [
    [own],
    [{ string: 2, fret: 5 }],
  ])
})

test('a note that two voices have is one string struck once, where either says it is', () => {
  const neck = { tuning: STANDARD_GUITAR_TUNING, capo: 0 }
  const own = { string: 2, fret: 5 }
  assert.deepEqual(placesTogether([notesOf(64), notesOf([64, own])], neck), [
    [own],
    [own],
  ])
  // Each with a place of its own, they are two.
  const other = { string: 3, fret: 9 }
  assert.deepEqual(
    placesTogether([notesOf([64, own]), notesOf([64, other])], neck),
    [[own], [other]],
  )
})
