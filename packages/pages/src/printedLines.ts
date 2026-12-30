// The lines of music on a page: which staves are played together, how each
// line ends, and what its start shows of a piece that begins there.

import type { Ink } from './ink.ts'
import { stavesIn, type Staff } from './printedStaves.ts'

export { inkOf, lightOf } from './ink.ts'

export type PrintedLine = {
  // How many staves are played together.
  staves: number
  // The box round its staves, in the pixels of the page's picture.
  left: number
  right: number
  top: number
  bottom: number
  // How far apart two lines of a staff are.
  unit: number
  // How it ends: in the thin and the thick bar line of a piece's end, in the
  // same with the dots of a repeat, or in anything else.
  end: 'final' | 'repeat' | 'other'
  // Whether a number, a name, or other large print stands over its start.
  isNamed: boolean
  // Where the page is cut to begin a piece with this line: between the print
  // of the line before and what belongs to this one. The first line's is the
  // top of the page.
  cut: number
}

// What is on a page, from its top.
export type PrintedPage = {
  lines: PrintedLine[]
  // The heights the page can be cut at: its top, over each of the other lines,
  // and round what no line was found in, as words.
  cuts: number[]
}

// Two staves are joined by a line down from one to the next at their left
// end, or by the bar line at their right end. The most of it that may be
// missing, in a worn print.
const MOST_MISSING = 0.1
// How wide the thick bar line of an end is at least, in the distance between
// two lines of the staff, and the thin and the thick one where the print ran
// together. Print has the thin one at 0.16 and the thick one at 0.5, and worn
// print the thin one at up to 0.3.
const THICK = 0.4
const RUN_TOGETHER = 0.7
// What stands over a line's start as its number or its name is at least this
// high, in the same distance. A measure's number and a finger's are smaller.
const NAME_HEIGHT = 1.3
// How far over a line its number or name can stand, and how far from the
// line's left end it can begin.
const NAME_OVER = 10
const NAME_IN = 3

function topAt(staff: Staff, x: number): number {
  const { left, right, top } = staff
  const share = right > left ? (x - left) / (right - left) : 0
  return top.left + (top.right - top.left) * share
}

// How far an upright line of the page goes aside for each pixel down, on a
// page that was scanned or taken a little turned.
function leanOf({ left, right, top }: Staff): number {
  return right > left ? (top.left - top.right) / (right - left) : 0
}

function isInk(ink: Ink, x: number, y: number): boolean {
  return x >= 0 && x < ink.width && ink.at[y * ink.width + x] === 1
}

// The share of an upright line that is print, down from a place on the page.
// A worn one is a pixel aside in places.
function shareOfInk(
  ink: Ink,
  from: { x: number; y: number },
  bottom: number,
  lean: number,
): number {
  let count = 0
  const first = Math.max(0, Math.round(from.y))
  const last = Math.min(ink.height - 1, Math.round(bottom))
  for (let y = first; y <= last; y += 1) {
    const x = Math.round(from.x + (y - first) * lean)
    if (isInk(ink, x - 1, y) || isInk(ink, x, y) || isInk(ink, x + 1, y)) {
      count += 1
    }
  }
  return count / Math.max(1, last - first + 1)
}

function areJoined(ink: Ink, upper: Staff, lower: Staff): boolean {
  const { unit } = upper
  const lean = leanOf(upper)
  const joinedNear = (end: number) => {
    for (let x = end - unit; x <= end + unit; x += 1) {
      const from = { x, y: topAt(upper, x) + 4 * unit }
      const share = shareOfInk(ink, from, topAt(lower, x), lean)
      if (share >= 1 - MOST_MISSING) return true
    }
    return false
  }
  return joinedNear(upper.left) || joinedNear(upper.right)
}

type Bar = { left: number; right: number }

// The bar lines at a staff's right end: its columns that are print from the
// top line to the bottom one.
function lastBars(ink: Ink, staff: Staff): Bar[] {
  const { right, unit } = staff
  const lean = leanOf(staff)
  const bars: Bar[] = []
  const end = Math.min(ink.width - 1, Math.round(right + unit))
  for (let x = Math.round(right - 3 * unit); x <= end; x += 1) {
    const top = Math.round(topAt(staff, x))
    let count = 0
    for (let y = top; y <= top + 4 * unit; y += 1) {
      if (isInk(ink, Math.round(x + (y - top) * lean), y)) count += 1
    }
    if (count < 0.85 * 4 * unit) continue
    const last = bars.at(-1)
    if (last && x - last.right <= 2) last.right = x
    else bars.push({ left: x, right: x })
  }
  return bars
}

// Whether the two dots of a repeat stand before a bar line: print in the two
// spaces at the staff's middle, and at most a stain in the two outer ones.
function hasDots(ink: Ink, staff: Staff, bar: Bar): boolean {
  const { unit } = staff
  const inSpace = (space: number) => {
    let count = 0
    for (let x = bar.left - 1.4 * unit; x < bar.left - 2; x += 1) {
      const column = Math.round(x)
      const top = topAt(staff, column) + space * unit
      for (let y = top + 0.25 * unit; y <= top + 0.75 * unit; y += 1) {
        if (isInk(ink, column, Math.round(y))) count += 1
      }
    }
    return count / (unit * unit)
  }
  const dots = Math.min(inSpace(1), inSpace(2))
  return dots > 0.07 && Math.max(inSpace(0), inSpace(3)) < dots / 2
}

function endOf(ink: Ink, staff: Staff): PrintedLine['end'] {
  const bars = lastBars(ink, staff)
  const last = bars.at(-1)
  if (!last || last.right < staff.right - staff.unit) return 'other'
  const widthOf = (bar: Bar) => (bar.right - bar.left + 1) / staff.unit
  const before = bars.at(-2)
  const thin =
    before &&
    last.left - before.right < 1.2 * staff.unit &&
    widthOf(before) < widthOf(last)
      ? before
      : undefined
  if (widthOf(last) < (thin ? THICK : RUN_TOGETHER)) return 'other'
  return hasDots(ink, staff, thin ?? last) ? 'repeat' : 'final'
}

type Box = { left: number; top: number; right: number; bottom: number }

// The boxes round each piece of print in a part of the page that hangs
// together, but for those that go on past its lower edge, as a clef does.
function printIn(ink: Ink, area: Box): Box[] {
  const width = area.right - area.left
  const height = area.bottom - area.top
  if (width <= 0 || height <= 0) return []
  const seen = new Uint8Array(width * height)
  const boxes: Box[] = []
  for (let start = 0; start < seen.length; start += 1) {
    const isNew = (x: number, y: number) =>
      x >= 0 &&
      x < width &&
      y >= 0 &&
      y < height &&
      seen[y * width + x] === 0 &&
      isInk(ink, area.left + x, area.top + y)
    const box = { left: width, top: height, right: 0, bottom: 0 }
    const first = { x: start % width, y: Math.floor(start / width) }
    if (!isNew(first.x, first.y)) continue
    seen[start] = 1
    const open = [first]
    for (let next = open.pop(); next; next = open.pop()) {
      const { x, y } = next
      box.left = Math.min(box.left, x)
      box.right = Math.max(box.right, x)
      box.top = Math.min(box.top, y)
      box.bottom = Math.max(box.bottom, y)
      for (let aside = -1; aside <= 1; aside += 1) {
        for (let down = -1; down <= 1; down += 1) {
          if (!isNew(x + aside, y + down)) continue
          seen[(y + down) * width + x + aside] = 1
          open.push({ x: x + aside, y: y + down })
        }
      }
    }
    if (box.bottom < height - 1) {
      boxes.push({
        left: area.left + box.left,
        right: area.left + box.right,
        top: area.top + box.top,
        bottom: area.top + box.bottom,
      })
    }
  }
  return boxes
}

// Where the number or the name over a line's start begins, when it has one.
function nameOver(ink: Ink, staff: Staff, from: number): number | undefined {
  const { left, top, unit } = staff
  const area = {
    left: Math.max(0, Math.round(left - 4 * unit)),
    right: Math.min(ink.width, Math.round(left + 14 * unit)),
    top: Math.max(0, Math.round(Math.max(from, top.left - NAME_OVER * unit))),
    bottom: Math.round(top.left - 0.4 * unit),
  }
  const large = printIn(ink, area).filter((box) => {
    const height = box.bottom - box.top + 1
    return height >= NAME_HEIGHT * unit && height <= 5 * unit
  })
  const isAtStart = large.some((box) => box.left <= left + NAME_IN * unit)
  return isAtStart ? Math.min(...large.map((box) => box.top)) : undefined
}

// The bands of a page from one height to another that have no print, or no
// more than a speck, from the top.
function blankBands(ink: Ink, from: number, to: number) {
  const bands: { top: number; bottom: number }[] = []
  for (let y = from; y < to; y += 1) {
    let count = 0
    for (let x = 0; x < ink.width; x += 1)
      count += ink.at[y * ink.width + x] ?? 0
    if (count > ink.width / 500) continue
    const last = bands.at(-1)
    if (last && y - last.bottom === 1) last.bottom = y
    else bands.push({ top: y, bottom: y })
  }
  return bands
}

// Where to cut between two lines: in the blank band over the lower one's
// number or name, or else in the widest one. With none, as where the notes
// of the two reach past each other, halfway.
function cutBetween(
  ink: Ink,
  from: number,
  to: number,
  name: number | undefined,
): number {
  const bands = blankBands(ink, Math.round(from), Math.round(name ?? to))
  const band =
    name === undefined
      ? bands.toSorted((a, b) => b.bottom - b.top - (a.bottom - a.top))[0]
      : bands.filter(({ top, bottom }) => bottom - top >= 2).at(-1)
  return Math.round(band ? (band.top + band.bottom) / 2 : (from + to) / 2)
}

// Where no line is found over this much of the page's height there is something
// else, as words, or a staff that was missed: the page can be cut there in each
// blank band that is so high.
const WITHOUT_LINES = 0.15
const LEAST_BAND = 0.01

function cutsWithoutLines(ink: Ink, lines: PrintedLine[]): number[] {
  const { height } = ink
  return [...lines, { top: height }].flatMap(({ top }, index) => {
    const from = lines[index - 1]?.bottom ?? 0
    if (top - from < WITHOUT_LINES * height) return []
    return blankBands(ink, from, top)
      .filter((band) => band.bottom - band.top >= LEAST_BAND * height)
      .filter((band) => band.top > 0 && band.bottom < height - 1)
      .filter(
        (band) =>
          !lines.some(({ cut }) => cut >= band.top && cut <= band.bottom),
      )
      .map((band) => Math.round((band.top + band.bottom) / 2))
  })
}

export function printedPage(ink: Ink): PrintedPage {
  const systems: Staff[][] = []
  for (const staff of stavesIn(ink)) {
    const system = systems.at(-1)
    const above = system?.at(-1)
    if (system && above && areJoined(ink, above, staff)) system.push(staff)
    else systems.push([staff])
  }
  const lines: PrintedLine[] = []
  for (const system of systems) {
    const [first] = system
    const last = system.at(-1)
    if (!first || !last) continue
    const { unit } = first
    const before = lines.at(-1)
    const from = before ? before.bottom + 0.5 * unit : 0
    const top = Math.min(first.top.left, first.top.right)
    const name = nameOver(ink, first, from)
    const ends = system.map((staff) => endOf(ink, staff))
    // The staves of a line end alike, so what most of them show holds.
    const most = (end: PrintedLine['end']) =>
      ends.filter((one) => one === end).length * 2 >= ends.length
    lines.push({
      staves: system.length,
      left: Math.min(...system.map(({ left }) => left)),
      right: Math.max(...system.map(({ right }) => right)),
      top: Math.round(top),
      bottom: Math.round(
        Math.max(last.top.left, last.top.right) + 4 * last.unit,
      ),
      unit,
      end: (['final', 'repeat'] as const).find(most) ?? 'other',
      isNamed: name !== undefined,
      cut: before ? cutBetween(ink, from, top, name) : 0,
    })
  }
  const cuts = [
    0,
    ...lines.map(({ cut }) => cut),
    ...cutsWithoutLines(ink, lines),
  ]
  return { lines, cuts: [...new Set(cuts)].toSorted((a, b) => a - b) }
}
