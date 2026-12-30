// How the lines of a photographed page still bend once it no longer slants:
// a page that was not flat, or was seen from an angle.

import type { Gray } from './picture.ts'
import { noLargerThan } from './slant.ts'

const FINE = 1500
// The page is looked at in so many upright strips, and each of them in so
// many heights.
const STRIPS = 12
const HEIGHTS = 8
// How far the lines of one strip may be from those of the next, as a share of
// the page's height.
const FURTHEST = 0.006
// How alike two strips are at least where one tells how the other lies.
const ALIKE = 0.6
// Of all the places that were looked at, how many must tell something.
const ENOUGH = 0.3
// A bend smaller than this share of the page's height is not seen, and the page
// is left as it is: each time a picture is moved by less than a pixel, its
// finest marks grow a little fainter.
const LEAST_BEND = 0.0025
// The greatest that is believed, as a share of the page's height. More is a
// mistake in the finding of it.
const GREATEST_BEND = 0.06

type Finding = { x: number; y: number; slope: number; weight: number }

// How dark each row of a strip is, less its neighbourhood, so that lines tell
// and shadows and thick marks don't.
function rowsOf(small: Gray, left: number, right: number): Float32Array {
  const rows = new Float32Array(small.height)
  for (let y = 0; y < small.height; y += 1) {
    let sum = 0
    for (let x = left; x < right; x += 1) {
      sum += 255 - (small.data[y * small.width + x] ?? 0)
    }
    rows[y] = sum / (right - left)
  }
  return rows.map((row, y) => {
    let sum = 0
    for (let near = -3; near <= 3; near += 1) sum += rows[y + near] ?? row
    return row - sum / 7
  })
}

// How far down the lines of `other` are from those of `one`, between two
// heights, and how alike the two are, up to 1.
function between(
  one: Float32Array,
  other: Float32Array,
  top: number,
  bottom: number,
  furthest: number,
): { away: number; alike: number } {
  const alikeAt = (away: number) => {
    let both = 0
    let ones = 0
    let others = 0
    for (let y = top; y < bottom; y += 1) {
      const a = one[y] ?? 0
      const b = other[y + away] ?? 0
      both += a * b
      ones += a * a
      others += b * b
    }
    return both / Math.sqrt(ones * others || 1)
  }
  let away = 0
  let alike = alikeAt(0)
  for (let step = -furthest; step <= furthest; step += 1) {
    const found = alikeAt(step)
    if (found > alike) [away, alike] = [step, found]
  }
  // The top of the curve through the best and those beside it.
  const [before, after] = [alikeAt(away - 1), alikeAt(away + 1)]
  const curve = before - 2 * alike + after
  const nearer = curve < 0 ? (before - after) / (2 * curve) : 0
  return { away: away + nearer, alike }
}

// Solves equations as many as there are unknowns, by elimination.
function solved(rows: number[][]): number[] | undefined {
  const count = rows.length
  for (let column = 0; column < count; column += 1) {
    const rest = rows.slice(column)
    const best = rest.reduce((most, row) =>
      Math.abs(row[column] ?? 0) > Math.abs(most[column] ?? 0) ? row : most,
    )
    const lead = best[column] ?? 0
    if (Math.abs(lead) < 1e-9) return undefined
    const others = rows.filter((row) => row !== best)
    const scaled = best.map((value) => value / lead)
    rows = others.map((row) =>
      row.map((value, at) => value - (row[column] ?? 0) * (scaled[at] ?? 0)),
    )
    rows.splice(column, 0, scaled)
  }
  return rows.map((row) => row[count] ?? 0)
}

// What each of the six numbers of a bend adds to the slope of a line at a
// place: the slope of `droop` as it goes across.
function terms(x: number, y: number): number[] {
  return [1, 2 * x, 3 * x * x, y, 2 * x * y, 3 * x * x * y]
}

function fitted(findings: Finding[]): number[] | undefined {
  const rows = Array.from({ length: 6 }, () => Array<number>(7).fill(0))
  for (const { x, y, slope, weight } of findings) {
    const parts = [...terms(x, y), slope]
    for (const [at, row] of rows.entries()) {
      for (const [column, part] of parts.entries()) {
        row[column] = (row[column] ?? 0) + weight * (parts[at] ?? 0) * part
      }
    }
  }
  // A little is asked of each to be small, so that a page with music on half
  // of it bends no wilder on the other.
  for (const [at, row] of rows.entries()) {
    row[at] = (row[at] ?? 0) + 0.02 * findings.length
  }
  return solved(rows)
}

function slopeOf(bend: number[], x: number, y: number): number {
  return terms(x, y).reduce((sum, term, at) => sum + term * (bend[at] ?? 0), 0)
}

// The bend of a page that no longer slants, as `droop` takes it, or nothing
// for one that is as good as flat or too bare to tell.
export function bendOf(page: Gray): number[] {
  const { small, by } = noLargerThan(FINE, page)
  const { width, height } = small
  const strip = width / STRIPS
  const strips = Array.from({ length: STRIPS }, (_, at) =>
    rowsOf(small, Math.round(at * strip), Math.round((at + 1) * strip)),
  )
  const furthest = Math.max(2, Math.round(height * FURTHEST))
  const found: Finding[] = []
  const tall = height / HEIGHTS
  for (let at = 0; at + 1 < STRIPS; at += 1) {
    const one = strips[at] ?? new Float32Array()
    const other = strips[at + 1] ?? new Float32Array()
    for (let row = 0; row < HEIGHTS; row += 1) {
      const top = Math.round(row * tall)
      const bottom = Math.round((row + 1) * tall)
      const { away, alike } = between(one, other, top, bottom, furthest)
      if (alike < ALIKE || Math.abs(away) >= furthest) continue
      found.push({
        x: ((at + 1) * 2) / STRIPS - 1,
        y: ((row + 0.5) * 2) / HEIGHTS - 1,
        // From pixels a strip to pixels for each half of the page.
        slope: away * (STRIPS / 2),
        weight: alike,
      })
    }
  }
  if (found.length < (STRIPS - 1) * HEIGHTS * ENOUGH) return []
  const first = fitted(found)
  if (!first) return []
  // The few that go another way than the rest are left out, and it is fitted
  // again.
  const off = found.map(({ x, y, slope }) =>
    Math.abs(slope - slopeOf(first, x, y)),
  )
  const usual = off.toSorted((a, b) => a - b)[Math.floor(off.length / 2)] ?? 0
  const bend = fitted(
    found.filter((_, at) => (off[at] ?? 0) <= Math.max(1, usual * 3)),
  )
  if (!bend) return []
  const most = Math.max(...bend.map(Math.abs))
  const isBent = most > height * LEAST_BEND && most < height * GREATEST_BEND
  return isBent ? bend.map((part) => part * by) : []
}

// A page turned upside down bends the other way.
export function bendUpsideDown(bend: number[]): number[] {
  // What falls the same way from either side of the middle rises once the page
  // is turned, and so does what grows down the page.
  const signs = [1, -1, 1, -1, 1, -1]
  return bend.map((part, at) => part * (signs[at] ?? 1))
}
