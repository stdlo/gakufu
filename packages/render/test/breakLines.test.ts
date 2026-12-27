import assert from 'node:assert/strict'
import { test } from 'node:test'
import { breakLines, justify } from '../src/breakLines.ts'

test('measures fill a line until the next one would not fit', () => {
  assert.deepEqual(
    breakLines([200, 200, 200, 200, 200], 500, () => 50),
    [
      { first: 0, count: 2 },
      { first: 2, count: 2 },
      { first: 4, count: 1 },
    ],
  )
})

test('a measure wider than the line still gets a line of its own', () => {
  assert.deepEqual(
    breakLines([100, 900, 100], 500, () => 50),
    [
      { first: 0, count: 1 },
      { first: 1, count: 1 },
      { first: 2, count: 1 },
    ],
  )
})

test('a line is stretched to its full width in proportion to each measure', () => {
  assert.deepEqual(justify([100, 300], 550, 50, false), [175, 375])
})

test('the last line is stretched by a quarter at most', () => {
  assert.deepEqual(justify([100, 100], 1050, 50, true), [175, 125])
})

test('a line that starts with a wide key signature holds fewer measures', () => {
  const start = (first: number) => (first >= 2 ? 150 : 50)
  assert.deepEqual(breakLines([200, 200, 200, 200, 200], 500, start), [
    { first: 0, count: 2 },
    { first: 2, count: 1 },
    { first: 3, count: 1 },
    { first: 4, count: 1 },
  ])
})
