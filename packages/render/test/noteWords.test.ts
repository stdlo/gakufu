// Which row each of the words at the notes of a staff is on.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { levelsOf } from '../src/noteWords.ts'

test('words that a line of words reaches stand on the second row, and the first is free again after it', () => {
  const long = { left: 80, right: 330, rows: 1 }
  const reached = { left: 300, right: 450, rows: 1 }
  const after = { left: 500, right: 650, rows: 1 }
  assert.deepEqual(levelsOf([long, reached, after]), [0, 1, 0])
})

test('words side by side are on one row while there is a space between them', () => {
  const one = { left: 80, right: 120, rows: 1 }
  const apart = { left: 124, right: 160, rows: 1 }
  const close = { left: 123, right: 160, rows: 1 }
  assert.deepEqual(levelsOf([one, apart]), [0, 0])
  assert.deepEqual(levelsOf([one, close]), [0, 1])
})

test('words in two rows stand past all the rows of words they would meet, or in the rows left free', () => {
  const two = { left: 80, right: 330, rows: 2 }
  const one = { left: 200, right: 450, rows: 1 }
  const under = { left: 340, right: 600, rows: 2 }
  assert.deepEqual(levelsOf([two, one, under]), [0, 2, 0])
  const over = { ...under, rows: 3 }
  assert.deepEqual(levelsOf([two, one, over]), [0, 2, 3])
})
