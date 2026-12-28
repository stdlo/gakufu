import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  pitchAtStaffLine,
  staffLine,
  STANDARD_GUITAR_TUNING,
  tabPositions,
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
