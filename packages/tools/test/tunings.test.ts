import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  centsFrom,
  hertzOf,
  nearestNote,
  stringPlayed,
  TUNING_GROUPS,
  TUNINGS,
} from '../src/tunings.ts'

function twoPlaces(hertz: number): string {
  return hertz.toFixed(2)
}

test('the strings of the standard tuning have the frequencies they are known by', () => {
  assert.deepEqual(
    TUNINGS.standard.strings.map((string) => twoPlaces(hertzOf(string, 440))),
    ['82.41', '110.00', '146.83', '196.00', '246.94', '329.63'],
  )
})

test('all notes move with A', () => {
  assert.equal(twoPlaces(hertzOf(69, 442)), '442.00')
  assert.equal(twoPlaces(hertzOf(40, 432)), '80.91')
  assert.equal(centsFrom(69, 440, 442).toFixed(1), '-7.9')
})

test('any pitch is so many cents from its nearest note', () => {
  assert.equal(nearestNote(27.5, 440), 21)
  assert.equal(nearestNote(265, 440), 60)
  assert.equal(centsFrom(60, 265, 440).toFixed(1), '22.2')
  assert.equal(nearestNote(4186, 440), 108)
})

test('the string that is nearest is the one played, however far it is off', () => {
  const { strings } = TUNINGS.standard
  assert.equal(stringPlayed(strings, 60, 440), 0)
  assert.equal(stringPlayed(strings, 108, 440), 1)
  assert.equal(stringPlayed(strings, 400, 440), 5)
})

test('a string between two stays the one it was until it is clearly the other', () => {
  const { strings } = TUNINGS.standard
  // Halfway from E to A, and then a little nearer to A.
  assert.equal(stringPlayed(strings, 96, 440, 0), 0)
  assert.equal(stringPlayed(strings, 96, 440, 1), 1)
  assert.equal(stringPlayed(strings, 99, 440, 0), 1)
})

test('every tuning is chosen in one group, and in no other', () => {
  assert.deepEqual(
    TUNING_GROUPS.flatMap(({ tunings }) => tunings).toSorted(),
    Object.keys(TUNINGS).toSorted(),
  )
})
