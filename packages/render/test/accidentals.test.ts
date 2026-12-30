import assert from 'node:assert/strict'
import { test } from 'node:test'
import { newScore, type Alter, type Event, type Score } from '@gakufu/core'
import { accidentalsOf } from '../src/accidentals.ts'

type Written = [step: 'B' | 'F', alter: Alter, octave: number, tied?: 'tied']

// One staff of quarter notes in C major, or in a key with sharps.
function score(measures: Written[][], fifths = 0): Score {
  const empty = newScore({
    id: 'test',
    title: 'Test',
    instrument: 'recorder',
    key: { fifths, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: measures.length,
  })
  const events = (written: Written[]): Event[] =>
    written.map(([step, alter, octave, tied]) => ({
      duration: { base: 'quarter', dots: 0 },
      notes: [{ step, alter, octave, ...(tied && { tieToNext: true }) }],
    }))
  const staff = {
    measures: measures.map((written) => ({
      clef: 'treble' as const,
      voices: [{ events: events(written) }],
    })),
  }
  return { ...empty, parts: [{ instrument: 'recorder', staves: [staff] }] }
}

function shown(of: Score, measure: number) {
  const key = of.measures[measure]?.key ?? { fifths: 0, mode: 'major' }
  return accidentalsOf(of, { part: 0, staff: 0 }, measure, key).notes.flat(2)
}

test('an accidental lasts its measure on its own line only', () => {
  const written = score([
    [
      ['F', 1, 4],
      ['F', 1, 4],
      ['F', 1, 5],
      ['F', 0, 4],
    ],
  ])
  assert.deepEqual(shown(written, 0), ['needed', undefined, 'needed', 'needed'])
})

test('a note tied over a barline shows no accidental, and the next one does', () => {
  const written = score([
    [['B', -1, 4, 'tied']],
    [
      ['B', -1, 4, 'tied'],
      ['B', -1, 4],
      ['B', -1, 4],
      ['B', 0, 4],
    ],
  ])
  assert.deepEqual(shown(written, 0), ['needed'])
  assert.deepEqual(shown(written, 1), [
    undefined,
    undefined,
    'needed',
    'needed',
  ])
})

test('a note back in the key is recalled once after a measure that altered it', () => {
  const written = score([
    [['F', 1, 4]],
    [
      ['F', 0, 4],
      ['F', 0, 4],
    ],
    [['F', 0, 4]],
  ])
  assert.deepEqual(shown(written, 1), ['courtesy', undefined])
  assert.deepEqual(shown(written, 2), [undefined])
  // In a key with an F sharp, it is the sharp that is recalled.
  const inG = score([[['F', 0, 4]], [['F', 1, 4]]], 1)
  assert.deepEqual(shown(inG, 1), ['courtesy'])
})

test('a note the measure before already took back needs no recalling', () => {
  const written = score([
    [
      ['F', 1, 4],
      ['F', 0, 4],
    ],
    [['F', 0, 4]],
  ])
  assert.deepEqual(shown(written, 1), [undefined])
})
