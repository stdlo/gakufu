// The noteheads a notation program drew: which staff each is on, how high, and
// how long it is written.

import { isBarLine, type Staff, type System } from './engravedStaves.ts'
import {
  isIn,
  isLevel,
  isUpright,
  type Line,
  type Sign,
  type Signs,
} from './signs.ts'

// SMuFL's signs, by their places in it. The noteheads in the font's own part
// are Bravura's larger ones, which MuseScore draws with.
const HEADS = new Map([
  [0xe0a2, 1],
  [0xe0a3, 2],
  [0xe0a4, 4],
  [0xf4bc, 1],
  [0xf4bd, 2],
  [0xf4be, 4],
])
const DOT = 0xe1e7
const FLAGS = { first: 0xe240, last: 0xe24f }

// Signs of a font this much smaller than the staff's are a grace note's or a
// cue's.
export const SMALL = 3.4

export type Head = Sign & {
  staff: number
  // How many places over the staff's lowest line it stands.
  height: number
  isSmall: boolean
  // How many of it make a whole note, and its dots.
  length: number
  dots: number
}

export function heightOn(staff: Staff, y: number): number {
  return Math.round((staff.bottom - y) / (staff.space / 2))
}

function distance(staff: Staff, y: number): number {
  return Math.max(staff.top - y, y - staff.bottom, 0)
}

// Whether every short line that leads from a staff to a head is there.
function isLedTo(head: Sign, staff: Staff, ledgers: Line[]): boolean {
  const { space } = staff
  const middle = head.x + head.width / 2
  const isOver = head.y < staff.top
  const count = Math.floor(distance(staff, head.y) / space + 0.25)
  return Array.from({ length: count }, (_, index) =>
    isOver
      ? staff.top - (index + 1) * space
      : staff.bottom + (index + 1) * space,
  ).every((y) =>
    ledgers.some(
      ({ left, right, top }) =>
        Math.abs(top - y) < 0.2 * space && left < middle && right > middle,
    ),
  )
}

// The staff a head is on: one that short lines lead from, and else the nearest.
function staffOf(
  head: Sign,
  system: System,
  staves: Staff[],
  ledgers: Line[],
): Staff | undefined {
  const nearest = (some: Staff[]) =>
    some.toSorted((a, b) => distance(a, head.y) - distance(b, head.y))[0]
  const near = nearest(staves)
  if (!near || !system.staves.includes(near)) return undefined
  return (
    nearest(system.staves.filter((staff) => isLedTo(head, staff, ledgers))) ??
    near
  )
}

// The stems that touch a head, the nearest to an edge of it first. Two voices
// that share a note have two.
function stemsAt(head: Sign, stems: Line[], space: number): Line[] {
  const away = ({ left }: Line) =>
    Math.min(Math.abs(left - head.x), Math.abs(left - head.x - head.width))
  return stems
    .filter(
      (stem) =>
        away(stem) < 0.35 * space &&
        head.y > stem.top - 0.6 * space &&
        head.y < stem.bottom + 0.6 * space,
    )
    .toSorted((a, b) => away(a) - away(b))
}

// How many beams a stem has, or how many flags.
function beamsOn(stem: Line, { beams, signs }: Signs, space: number): number {
  const middles = beams
    .filter(
      ({ left, right }) =>
        right - left > 0.8 * space &&
        left < stem.left + 0.4 &&
        right > stem.left - 0.4,
    )
    .map(({ edgesAt }) => edgesAt(stem.left))
    .filter(
      ([top, bottom]) =>
        bottom > stem.top - 0.5 * space &&
        top < stem.bottom + 0.5 * space &&
        bottom - top < 0.9 * space,
    )
    .map(([top, bottom]) => (top + bottom) / 2)
    .toSorted((a, b) => a - b)
  // Two beams that meet at a stem stand at one height there.
  const drawn = middles.filter(
    (y, index) => index === 0 || y - (middles[index - 1] ?? 0) > 0.3 * space,
  )
  const flags = signs
    .filter(
      ({ code, x, y }) =>
        isIn(code, FLAGS) &&
        Math.abs(x - stem.left) < 0.4 * space &&
        y > stem.top - space &&
        y < stem.bottom + space,
    )
    .map(({ code }) => Math.floor((code - FLAGS.first) / 2) + 1)
  return Math.max(drawn.length, ...flags)
}

// Gives each dot to one head: the nearest to its left at whose height a dot
// would stand, that has none in the same column.
function giveDots(heads: Head[], signs: Sign[], space: number): void {
  const pairs = signs
    .filter(({ code }) => code === DOT)
    .flatMap((dot) =>
      heads.map((head) => {
        const over = (head.y - dot.y) / (space / 2)
        // The dot of a note on a line stands in the space over it, or under it
        // for the lower of two voices.
        const isOnLine = head.height % 2 === 0
        const off = isOnLine
          ? Math.abs(Math.abs(over) - 1) + (over < 0 ? 0.3 : 0)
          : Math.abs(over)
        const gap = (dot.x - head.x - head.width) / space
        return { dot, head, gap, off }
      }),
    )
    .filter(({ gap, off }) => gap > 0 && gap < 3.6 && off < 2.5)
    .toSorted((a, b) => a.gap + 1.2 * a.off - (b.gap + 1.2 * b.off))
  const given = new Set<Sign>()
  const columns = new Map<Head, number[]>()
  for (const { dot, head } of pairs) {
    const taken = columns.get(head) ?? []
    const isTaken = taken.some((x) => Math.abs(x - dot.x) < 0.5)
    if (given.has(dot) || isTaken) continue
    given.add(dot)
    columns.set(head, [...taken, dot.x])
    head.dots += 1
  }
}

// The noteheads of a system, on whichever of its staves each is.
export function headsOn(system: System, staves: Staff[], signs: Signs): Head[] {
  const { space } = system.staves[0] ?? { space: 0 }
  const ledgers = signs.lines.filter(
    (line) => isLevel(line) && line.right - line.left < 4 * space,
  )
  const heads = signs.signs.flatMap((sign): Head[] => {
    const length = HEADS.get(sign.code)
    if (length === undefined) return []
    const staff = staffOf(sign, system, staves, ledgers)
    if (!staff) return []
    return [
      {
        ...sign,
        staff: system.staves.indexOf(staff),
        height: heightOn(staff, sign.y),
        isSmall: sign.size < SMALL * staff.space,
        length,
        dots: 0,
      },
    ]
  })
  const stems = signs.lines.filter(
    (line) =>
      isUpright(line) &&
      line.bottom - line.top > 1.2 * space &&
      !(
        system.staves.some((staff) => isBarLine(line, staff, system.staves)) &&
        system.edges.some((x) => Math.abs(x - line.left) < 0.1)
      ),
  )
  for (const [index, head] of heads.entries()) {
    if (head.length !== 4) continue
    // Two heads drawn over one another are of two voices, each with its stem.
    const under = heads
      .slice(0, index)
      .filter(
        ({ x, y }) => Math.abs(x - head.x) < 0.1 && Math.abs(y - head.y) < 0.1,
      ).length
    const stem = stemsAt(head, stems, space)[under]
    if (stem) head.length *= 2 ** beamsOn(stem, signs, space)
  }
  giveDots(heads, signs.signs, space)
  return heads
}
