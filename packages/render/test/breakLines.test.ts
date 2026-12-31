import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fillLine, justify, type Line } from '../src/breakLines.ts'

// Every line of a score whose measures are this wide, each filled in turn
// from where the one before it ended. A line that is not the last of
// `keep` is kept if it still fits.
function breakLines(
  widths: number[],
  lineWidth: number,
  margins: (first: number, count: number) => number,
  keep: Line[] = [],
): Line[] {
  const lines: Line[] = []
  for (
    let first = 0;
    first < widths.length;
    first += lines.at(-1)?.count ?? 1
  ) {
    const fits = (count: number) =>
      widths.slice(first, first + count).reduce((sum, width) => sum + width) <=
      lineWidth - margins(first, count)
    const before = keep.slice(0, -1).find((line) => line.first === first)
    const count = fillLine(first, widths.length, fits, before?.count)
    lines.push({ first, count })
  }
  return lines
}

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

test('the measures still to be written take all that is left of the line', () => {
  assert.deepEqual(
    justify([100, 100, 100, 100], 650, 50, false, 2),
    [150, 100, 200, 200],
  )
  // On a line that is too full, every measure gives way.
  assert.deepEqual(
    justify([200, 200, 200], 550, 50, false, 2),
    [216.66666666666669, 166.66666666666669, 166.66666666666669],
  )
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

test('a line whose measures are not all measured cannot be told yet', () => {
  const widths = [200, 300, undefined, 200]
  const fits = (first: number) => (count: number) => {
    const own = widths.slice(first, first + count)
    if (own.includes(undefined)) return undefined
    return own.reduce((sum: number, width) => sum + (width ?? 0), 0) <= 450
  }
  // The second measure does not fit beside the first, whatever the third is.
  assert.equal(fillLine(0, 4, fits(0)), 1)
  // Whether the third measure fits beside the second is not known.
  assert.equal(fillLine(1, 4, fits(1)), undefined)
  assert.equal(fillLine(1, 4, fits(1), 2), undefined)
  // The last measure has a line to itself whatever its width.
  assert.equal(fillLine(3, 4, fits(3)), 1)
})

test('a line being filled ends before a measure another line holds', () => {
  const fits = (count: number) => count <= 4
  assert.equal(fillLine(0, 10, fits), 4)
  assert.equal(
    fillLine(0, 10, fits, undefined, (measure) => measure === 2),
    2,
  )
  // A line kept from before is not cut short.
  assert.equal(
    fillLine(0, 10, fits, 3, (measure) => measure === 2),
    3,
  )
})
