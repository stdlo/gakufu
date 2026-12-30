// Where the rows over and under a staff go, and how far out they are.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Box } from '../src/clearance.ts'
import { stackRows, type Row } from '../src/rows.ts'

// The staff's four spaces, from x 0 to 100, with nothing out of it.
const STAFF: Box = { x: 0, y: 0, w: 100, h: 40 }

// A row that draws a box ten high, up from its line, between two places
// along the staff. It is two spaces out at the least, and half a space clear.
function row(
  side: Row['side'],
  [from, to]: [number, number],
  more: Partial<Row> = {},
): Row {
  return {
    side,
    least: 2,
    gap: 0.5,
    draw: (ctx, line) => {
      ctx.fillRect(from, line * 10 - 10, to - from, 10)
    },
    ...more,
  }
}

function linesOf(rows: Row[], ink: Box[] = [STAFF]): number[] {
  return stackRows(rows, ink).lines
}

test('a row is as near the staff as it may be where nothing is in its way, on either side', () => {
  // The foot of the staff is its fifth line, 4 from the top one.
  assert.deepEqual(
    linesOf([row('above', [0, 50]), row('below', [0, 50])]),
    [-2, 6],
  )
})

test('a row clears the notes that stand out of the staff under or over it, and no others', () => {
  const high: Box = { x: 0, y: -30, w: 20, h: 30 }
  const low: Box = { x: 0, y: 40, w: 20, h: 30 }
  // Three spaces out of the staff and half a space clear, and a row under the
  // staff is a space high from its foot.
  assert.deepEqual(
    linesOf([row('above', [0, 50]), row('below', [0, 50])], [STAFF, high, low]),
    [-3.5, 8.5],
  )
  assert.deepEqual(
    linesOf(
      [row('above', [30, 50]), row('below', [30, 50])],
      [STAFF, high, low],
    ),
    [-2, 6],
  )
})

test('rows over one another go outward in the order they come in, each by its own gap', () => {
  assert.deepEqual(
    linesOf([
      row('above', [0, 50]),
      row('below', [0, 50]),
      row('above', [40, 90], { gap: 1 }),
      row('below', [40, 90]),
      row('below', [40, 90], { gap: 1 }),
    ]),
    [-2, 6, -4, 7.5, 9.5],
  )
})

test('rows side by side may stand level, but what is read along the whole line has nothing level with it', () => {
  const near = row('below', [0, 20])
  assert.deepEqual(linesOf([near, row('below', [60, 90])]), [6, 6])
  assert.deepEqual(
    linesOf([near, row('below', [60, 90], { isAlone: true })]),
    [6, 7.5],
  )
})

test('the ink that comes back is that of the staff and of each row where it was put', () => {
  const { ink } = stackRows(
    [row('above', [0, 50]), row('below', [0, 50])],
    [STAFF],
  )
  assert.deepEqual(
    [
      Math.min(...ink.map(({ y }) => y)),
      Math.max(...ink.map(({ y, h }) => y + h)),
    ],
    [-30, 60],
  )
})
