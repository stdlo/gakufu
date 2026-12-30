// The staves of a straight page, and which way up they stand.

import type { Gray } from './picture.ts'
import { noLargerThan } from './slant.ts'

const FINE = 1800
const PAPER = 220
// A pixel that is this much darker than the paper is part of a line, which a
// smaller picture shows gray.
const LEAST_LINE = 30
// How much of the longest line a row must have to be a staff line.
const AS_LONG = 0.45
// How far the spaces of one staff may differ, as a share of a space.
const UNEVEN = 0.25

export type Staff = {
  // In pixels of the page: its first and last line, the space between two
  // lines, and where its lines begin and end.
  top: number
  bottom: number
  space: number
  left: number
  right: number
}

function isDark({ width, data }: Gray, x: number, y: number): boolean {
  return PAPER - (data[y * width + x] ?? PAPER) > LEAST_LINE
}

// The rows that are lines from one side of the music to the other, each by
// its middle.
function lineRows(small: Gray): number[] {
  const { width, height } = small
  const counts = Array.from({ length: height }, (_, y) => {
    let count = 0
    for (let x = 0; x < width; x += 1) if (isDark(small, x, y)) count += 1
    return count
  })
  // The page's edge or a frame may be longer than any staff line.
  const longest = counts.toSorted((a, b) => b - a)[Math.floor(height / 100)]
  const least = Math.max(width * 0.2, (longest ?? 0) * AS_LONG)
  const rows: number[] = []
  let from: number | undefined
  for (let y = 0; y <= height; y += 1) {
    const isLine = (counts[y] ?? 0) >= least
    if (isLine) from ??= y
    else if (from !== undefined) {
      rows.push((from + y - 1) / 2)
      from = undefined
    }
  }
  return rows
}

// How much of the first two spaces of a staff must have its lines: a worn
// print has gaps in them.
const MOSTLY = 0.8

// Where the lines of a staff begin, looked for from one side: the first
// column from which four of the five mostly go on for two spaces.
function endOf(small: Gray, lines: number[], step: 1 | -1): number {
  const { width } = small
  const space = ((lines.at(-1) ?? 0) - (lines[0] ?? 0)) / 4
  const long = Math.round(space * 2)
  const isOnLines = (x: number) =>
    lines.filter((line) =>
      [-1, 0, 1].some((away) => isDark(small, x, Math.round(line) + away)),
    ).length >= 4
  const first = step === 1 ? 0 : width - 1
  const columns = Array.from({ length: width }, (_, at) =>
    isOnLines(first + step * at) ? 1 : 0,
  )
  const start = columns.findIndex((isOn, at) => {
    if (!isOn) return false
    const ahead = columns.slice(at, at + long)
    return ahead.reduce<number>((sum, one) => sum + one, 0) >= long * MOSTLY
  })
  return first + step * Math.max(0, start) + (step === 1 ? 0 : 1)
}

export function stavesOf(page: Gray): Staff[] {
  const { small, by } = noLargerThan(FINE, page)
  const rows = lineRows(small)
  const staves: Staff[] = []
  for (let at = 0; at + 4 < rows.length;) {
    const lines = rows.slice(at, at + 5)
    const spaces = lines
      .slice(1)
      .map((line, index) => line - (lines[index] ?? 0))
    const space = spaces.reduce((sum, one) => sum + one, 0) / 4
    const isStaff =
      space >= 3 &&
      spaces.every(
        (one) => Math.abs(one - space) <= Math.max(1, space * UNEVEN),
      )
    if (!isStaff) {
      at += 1
      continue
    }
    staves.push({
      top: (lines[0] ?? 0) * by,
      bottom: (lines[4] ?? 0) * by,
      space: space * by,
      left: endOf(small, lines, 1) * by,
      right: endOf(small, lines, -1) * by,
    })
    at += 5
  }
  return staves
}

// How large a sign at the end of a staff is made to be compared, in spaces of
// the staff, and in how many cells for each space.
const SIGN = { from: 0.6, to: 3.6, over: 1.5 }
const CELLS = 3

// What stands at one end of a staff, as cells that say how dark it is there.
// Seen from the right it is turned upside down, as it would be seen if the page
// were.
function signAt(page: Gray, staff: Staff, end: 'left' | 'right'): number[] {
  const { space } = staff
  const cell = space / CELLS
  const across = Math.round((SIGN.to - SIGN.from) * CELLS)
  const down = Math.round((4 + 2 * SIGN.over) * CELLS)
  return Array.from({ length: across * down }, (_, index) => {
    const column = SIGN.from * space + (index % across) * cell
    const row = Math.floor(index / across) * cell - SIGN.over * space
    const x = end === 'left' ? staff.left + column : staff.right - column - cell
    const y = end === 'left' ? staff.top + row : staff.bottom - row - cell
    let sum = 0
    let count = 0
    for (let at = Math.round(y); at < y + cell; at += 1) {
      for (let along = Math.round(x); along < x + cell; along += 1) {
        sum += PAPER - (page.data[at * page.width + along] ?? PAPER)
        count += 1
      }
    }
    return sum / Math.max(1, count)
  })
}

// How alike two signs are, up to 1, leaving out what each row has in common,
// as the lines of the staff.
function likeness(one: number[], other: number[], across: number): number {
  const less = (sign: number[]) =>
    sign.map((value, index) => {
      const row = Math.floor(index / across) * across
      const cells = sign.slice(row, row + across)
      return value - Math.min(...cells)
    })
  const [a, b] = [less(one), less(other)]
  const mean = (cells: number[]) =>
    cells.reduce((sum, cell) => sum + cell, 0) / cells.length
  const [meanA, meanB] = [mean(a), mean(b)]
  let both = 0
  let ones = 0
  let others = 0
  for (const [index, value] of a.entries()) {
    const x = value - meanA
    const y = (b[index] ?? 0) - meanB
    both += x * y
    ones += x * x
    others += y * y
  }
  return both / Math.sqrt(ones * others || 1)
}

// How much alike the staves begin, or end, on the whole: each is held against
// the one most like it.
function sameness(page: Gray, staves: Staff[], end: 'left' | 'right'): number {
  const signs = staves.map((staff) => signAt(page, staff, end))
  const across = Math.round((SIGN.to - SIGN.from) * CELLS)
  const best = signs.map((sign, at) =>
    Math.max(
      ...signs
        .filter((_, other) => other !== at)
        .map((other) => likeness(sign, other, across)),
    ),
  )
  return best.toSorted((a, b) => a - b)[Math.floor(best.length / 2)] ?? 0
}

// For the page to be upside down, how alike the staves must end at least, and
// how much less they must differ there than where they begin.
const ALIKE = 0.65
const PLAINLY = 0.6

// Whether a page stands on its head. Every staff begins with a clef, and the
// clefs of a page are alike to a hair, while hardly two staves end the same.
// A page that does not say is left as it is.
export function isUpsideDown(page: Gray, staves: Staff[]): boolean {
  if (staves.length < 3) return false
  const atEnd = sameness(page, staves, 'right')
  const atStart = sameness(page, staves, 'left')
  return atEnd > ALIKE && 1 - atEnd < (1 - atStart) * PLAINLY
}
