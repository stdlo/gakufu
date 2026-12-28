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

test('a measure wider than the line is drawn as wide as the line', () => {
  assert.deepEqual(justify([700], 550, 50, false), [550])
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

test('lines that still fit keep their measures when one measure changes width', () => {
  const before = breakLines([200, 200, 200, 200, 200, 200], 500, () => 50)
  assert.deepEqual(before, [
    { first: 0, count: 2 },
    { first: 2, count: 2 },
    { first: 4, count: 2 },
  ])
  // The first measure shrank enough for a third to fit beside it, which
  // would shift every line: the lines stay as they were.
  const after = breakLines([40, 200, 200, 200, 200, 200], 500, () => 50, before)
  assert.deepEqual(after, before)
})

test('a line that no longer fits is broken again, and the rest follow', () => {
  const before = breakLines([200, 200, 200, 200], 500, () => 50)
  const after = breakLines([200, 300, 200, 200], 500, () => 50, before)
  assert.deepEqual(after, [
    { first: 0, count: 1 },
    { first: 1, count: 1 },
    { first: 2, count: 2 },
  ])
})

test('a line that has to warn of the next one holds fewer measures', () => {
  // The third measure starts in a new key.
  const margins = (first: number, count: number) =>
    first + count === 2 ? 150 : 50
  assert.deepEqual(breakLines([200, 200, 200, 200], 500, margins), [
    { first: 0, count: 1 },
    { first: 1, count: 2 },
    { first: 3, count: 1 },
  ])
})
