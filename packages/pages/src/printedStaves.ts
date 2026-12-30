// The staves on a page, found by their five lines alone. It takes a fraction
// of a second and needs nothing fetched, so the page can be cut into its
// pieces before what reads the music is started. What reads the music finds
// the staves again in its own way.

import type { Ink } from './ink.ts'

export type Staff = {
  left: number
  right: number
  // Where the middles of its top and bottom lines are at its two ends: a page
  // is seldom scanned quite straight.
  top: { left: number; right: number }
  // How far apart two of its lines are.
  unit: number
}

// Five lines crossed by one column of pixels.
type Crossing = { x: number; top: number; unit: number }

// Every this many pixels a column is looked at.
const COLUMN_STEP = 3
const LEAST_UNIT = 4
// How far from even the four gaps between five lines may be, and how thick a
// line may be, in the distance between two of them.
const UNEVEN = 0.2
const THICKEST = 0.45
// The least a staff spans, in the page's width.
const LEAST_WIDTH = 0.12
// Words can stand as evenly as five lines do. The least share of what a staff
// spans that its lines are drawn along, and the least that they are alone in.
// On the scans and prints tried, no staff was under 0.76 and 0.17 but in a poor photo,
// and nearly nothing else was over 0.13 in the second.
const LEAST_DRAWN = 0.75
const LEAST_ALONE = 0.12
// How many staves a page can have at most. One whose lines cross its columns
// more often than so many would, as the hatching of a picture does, is no page
// of music, and to put them all together would take minutes.
const MOST_STAVES = 40

// Where the five lines of a staff cross a column with nothing between them.
function crossingsIn(ink: Ink, x: number, found: Crossing[]): void {
  const { width, height, at } = ink
  // The middle and the thickness of the last five runs of ink.
  const middles = [0, 0, 0, 0, 0]
  const thick = [0, 0, 0, 0, 0]
  let runs = 0
  let y = 0
  while (y < height) {
    while (y < height && at[y * width + x] === 0) y += 1
    const start = y
    while (y < height && at[y * width + x] === 1) y += 1
    if (y === start) break
    middles.shift()
    middles.push((start + y - 1) / 2)
    thick.shift()
    thick.push(y - start)
    runs += 1
    if (runs < 5) continue
    const [top = 0] = middles
    const unit = ((middles[4] ?? 0) - top) / 4
    if (unit < LEAST_UNIT) continue
    const isEven = middles.every(
      (middle, line) => Math.abs(middle - top - line * unit) <= UNEVEN * unit,
    )
    if (isEven && thick.every((one) => one <= THICKEST * unit)) {
      found.push({ x, top, unit })
    }
  }
}

export function middleOf(numbers: number[]): number {
  return numbers.toSorted((a, b) => a - b)[Math.floor(numbers.length / 2)] ?? 0
}

// The crossings of each staff together, from its left end. A staff goes on
// where the last of its crossings was, or a little over or under it, and as
// large: the bar lines of five staves can be as even as the lines of one.
function together(crossings: Crossing[]): Crossing[][] {
  const staves: Crossing[][] = []
  for (const crossing of crossings) {
    let nearest: Crossing[] | undefined
    let least = Infinity
    for (const staff of staves) {
      const last = staff.at(-1)
      if (!last) continue
      const away = Math.abs(last.top - crossing.top)
      const room = 0.5 * crossing.unit + 0.03 * (crossing.x - last.x)
      const isAsLarge =
        Math.abs(last.unit - crossing.unit) <= UNEVEN * last.unit
      if (isAsLarge && away < room && away < least) {
        nearest = staff
        least = away
      }
    }
    if (nearest) nearest.push(crossing)
    else staves.push([crossing])
  }
  return staves
}

// How many of a staff's lines are at this column.
function linesAt(ink: Ink, x: number, top: number, unit: number): number {
  let lines = 0
  for (let line = 0; line < 5; line += 1) {
    const middle = Math.round(top + line * unit)
    for (let y = middle - 2; y <= middle + 2; y += 1) {
      if (ink.at[y * ink.width + x] === 1) {
        lines += 1
        break
      }
    }
  }
  return lines
}

// Where a staff ends, going on from one of its columns to the left or right:
// past the bar lines and the clef, which no crossing is found at.
function endOf(
  ink: Ink,
  from: { x: number; top: number },
  unit: number,
  slope: number,
  direction: 1 | -1,
): number {
  let end = from.x
  for (let x = from.x; x >= 0 && x < ink.width; x += direction) {
    if (Math.abs(x - end) > 0.3 * unit) break
    const top = from.top + (x - from.x) * slope
    if (linesAt(ink, x, top, unit) >= 3) end = x
  }
  return end
}

// Whether the lines of a staff are there between its crossings.
function areLines(ink: Ink, crossings: Crossing[], unit: number): boolean {
  let looked = 0
  let drawn = 0
  crossings.forEach((crossing, index) => {
    const next = crossings[index + 1]
    if (!next) return
    const slope = (next.top - crossing.top) / (next.x - crossing.x)
    for (let x = crossing.x; x < next.x; x += COLUMN_STEP) {
      const top = crossing.top + (x - crossing.x) * slope
      looked += 1
      if (linesAt(ink, x, top, unit) >= 4) drawn += 1
    }
  })
  return (
    drawn >= LEAST_DRAWN * looked && crossings.length >= LEAST_ALONE * looked
  )
}

function staffOf(ink: Ink, crossings: Crossing[]): Staff | undefined {
  const [first] = crossings
  const last = crossings.at(-1)
  if (!first || !last) return undefined
  if (last.x - first.x < LEAST_WIDTH * ink.width) return undefined
  const unit = middleOf(crossings.map((crossing) => crossing.unit))
  // The ends are where the middle of several crossings is, since one alone may
  // be a pixel or two off.
  const share = Math.max(1, Math.floor(crossings.length / 5))
  const endAt = (some: Crossing[]) => ({
    x: middleOf(some.map(({ x }) => x)),
    top: middleOf(some.map(({ top }) => top)),
  })
  const start = endAt(crossings.slice(0, share))
  const end = endAt(crossings.slice(-share))
  const slope = end.x > start.x ? (end.top - start.top) / (end.x - start.x) : 0
  if (!areLines(ink, crossings, unit)) return undefined
  const left = endOf(ink, first, unit, slope, -1)
  const right = endOf(ink, last, unit, slope, 1)
  return {
    left,
    right,
    top: {
      left: first.top + (left - first.x) * slope,
      right: last.top + (right - last.x) * slope,
    },
    unit,
  }
}

// The staves of a page from the top. A staff of six lines, as tablature has,
// is found as the five of them that cross the most columns.
export function stavesIn(ink: Ink): Staff[] {
  const crossings: Crossing[] = []
  const most = (MOST_STAVES * ink.width) / COLUMN_STEP
  for (let x = 0; x < ink.width; x += COLUMN_STEP) {
    crossingsIn(ink, x, crossings)
    if (crossings.length > most) return []
  }
  const found = together(crossings)
    .toSorted((a, b) => b.length - a.length)
    .flatMap((some) => staffOf(ink, some) ?? [])
  const staves: Staff[] = []
  for (const staff of found) {
    const isAnother = staves.every(
      (other) =>
        Math.abs(other.top.left - staff.top.left) >= 4 * other.unit ||
        other.right < staff.left ||
        staff.right < other.left,
    )
    if (isAnother) staves.push(staff)
  }
  return staves.toSorted((a, b) => a.top.left - b.top.left)
}
