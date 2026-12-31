// The staves a notation program drew on a page, the systems they make, and
// where each measure of a system starts and ends.

import { isLevel, isUpright, type Line, type Signs } from './signs.ts'

export type Staff = {
  left: number
  right: number
  top: number
  bottom: number
  // How far apart two of its lines are.
  space: number
}

export type System = {
  staves: Staff[]
  // The room each staff's own signs are in: half of the way to the staff over
  // it and to the one under it, of this system or the next.
  rooms: { top: number; bottom: number }[]
  // Where its measures part, with its two ends.
  edges: number[]
}

// Lines that differ by less than this, a small part of a point, are drawn in
// one place.
const SAME = 0.15
// A staff is longer than a line under a word, and than any ledger line.
const SHORTEST_STAFF = 60
const SHORTEST_PIECE = 8
const THICKEST_LINE = 5

// Level lines, each piece that goes on from another joined to it: a program may
// draw a staff a measure at a time.
function levelLines(lines: Line[]): Line[] {
  const joined: Line[] = []
  const pieces = lines
    .filter((line) => isLevel(line) && line.right - line.left > SHORTEST_PIECE)
    .toSorted((a, b) => a.left - b.left)
  for (const piece of pieces) {
    const before = joined.find(
      (line) =>
        Math.abs(line.top - piece.top) < SAME && piece.left - line.right < 1,
    )
    if (before) before.right = Math.max(before.right, piece.right)
    else joined.push({ ...piece })
  }
  return joined
    .filter(({ left, right }) => right - left > SHORTEST_STAFF)
    .toSorted((a, b) => a.top - b.top)
}

// Five lines as far apart as one another that start in one place. Two staves can
// stand side by side, with a gap before a coda.
export function stavesOf(lines: Line[]): Staff[] {
  const level = levelLines(lines)
  const staves: Staff[] = []
  const taken = new Set<Line>()
  for (const first of level) {
    if (taken.has(first)) continue
    const under = level.filter(
      (line) =>
        line.top > first.top + SAME && Math.abs(line.left - first.left) < 1,
    )
    const space = (under[0]?.top ?? Infinity) - first.top
    const four = under.slice(0, 4)
    const isStaff =
      four.length === 4 &&
      four.every(
        ({ top }, index) =>
          Math.abs(top - first.top - (index + 1) * space) < SAME,
      )
    if (!isStaff) continue
    for (const line of [first, ...four]) taken.add(line)
    const { left, right, top } = first
    staves.push({ left, right, top, bottom: top + 4 * space, space })
  }
  return staves
}

// A line up one end or the other of two staves joins them in a system.
function areJoined(above: Staff[], below: Staff, uprights: Line[]): boolean {
  const [top] = above
  const last = above.at(-1)
  if (!top || !last) return false
  return uprights.some(
    (line) =>
      Math.abs(line.left - below.left) < 3 &&
      line.top >= top.top - 1 &&
      line.top < last.bottom + 1 &&
      line.bottom > below.top - 1,
  )
}

// A bar line goes over a staff whole, and ends at an edge of it or of another
// staff of its system. A stem that goes as far ends elsewhere.
export function isBarLine(line: Line, staff: Staff, staves: Staff[]): boolean {
  const near = 0.12 * staff.space
  const isEdge = (y: number) =>
    staves.some(
      ({ top, bottom }) =>
        Math.abs(y - top) < near || Math.abs(y - bottom) < near,
    )
  return (
    line.top < staff.top + near &&
    line.bottom > staff.bottom - near &&
    isEdge(line.top) &&
    isEdge(line.bottom)
  )
}

// The bar lines of a repeat or of an end stand this near each other, in spaces
// of the staff, and make one edge.
const ONE_BAR = 2.2

function edgesOf(staves: Staff[], uprights: Line[]): number[] {
  const [first] = staves
  if (!first) return []
  const { left, right, space } = first
  const isOverAll = ({ left: x }: Line) =>
    staves.every((staff) =>
      uprights.some(
        (line) =>
          Math.abs(line.left - x) < 0.4 && isBarLine(line, staff, staves),
      ),
    )
  const found = uprights
    .filter(isOverAll)
    .map((line) => line.left)
    .toSorted((a, b) => a - b)
  const edges: number[] = []
  for (const x of found) {
    const last = edges.at(-1)
    if (last === undefined || x - last >= ONE_BAR * space) edges.push(x)
  }
  if ((edges[0] ?? Infinity) > left + 2 * space) edges.unshift(left)
  if ((edges.at(-1) ?? left) < right - 3 * space) edges.push(right)
  return edges
}

// A thick bar line may be drawn as a filled shape, which is a line here.
function thickLines({ beams }: Signs): Line[] {
  return beams.flatMap(({ left, right, edgesAt }) => {
    const [top, bottom] = edgesAt(left)
    const isThick = right - left < THICKEST_LINE && bottom - top > right - left
    return isThick ? [{ left, right: left, top, bottom }] : []
  })
}

export function systemsOf(signs: Signs): System[] {
  const staves = stavesOf(signs.lines)
  const uprights = [...signs.lines.filter(isUpright), ...thickLines(signs)]
  const groups: Staff[][] = []
  for (const staff of staves) {
    const joined = groups.findLast((group) => areJoined(group, staff, uprights))
    if (joined) joined.push(staff)
    else groups.push([staff])
  }
  const roomOf = (staff: Staff) => {
    const beside = staves.filter(
      ({ left, right }) => left < staff.right && right > staff.left,
    )
    const at = beside.indexOf(staff)
    const [above, below] = [beside[at - 1], beside[at + 1]]
    return {
      top: above ? (above.bottom + staff.top) / 2 : -Infinity,
      bottom: below ? (staff.bottom + below.top) / 2 : Infinity,
    }
  }
  return groups.map((group) => ({
    staves: group,
    rooms: group.map(roomOf),
    edges: edgesOf(group, uprights),
  }))
}
