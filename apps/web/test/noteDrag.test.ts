// How far a finger moves a note.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { stepsOfFinger } from '../src/noteDrag.ts'

test('a finger moves a note by a step for each 12 pixels, from 16 on, and one that slips moves none', () => {
  assert.equal(stepsOfFinger(12, 0, 6), 0)
  assert.equal(stepsOfFinger(16, 0, 6), 1)
  assert.equal(stepsOfFinger(-16, 0, 6), -1)
  assert.equal(stepsOfFinger(40, 1, 6), 3)
  assert.equal(stepsOfFinger(-88, 0, 6), -7)
})

test('where a step of the staff is more than 12 pixels on the screen, a finger moves a note by a step for each of those', () => {
  assert.equal(stepsOfFinger(16, 0, 20), 0)
  assert.equal(stepsOfFinger(44, 0, 20), 2)
  assert.equal(stepsOfFinger(-64, 0, 20), -3)
})

test('a finger that trembles between two steps stays at the one it was at', () => {
  assert.equal(stepsOfFinger(23, 1, 6), 1)
  assert.equal(stepsOfFinger(23, 2, 6), 2)
  assert.equal(stepsOfFinger(0, 1, 6), 0)
})
