// The margins of cleaned pages: where the music and the words of a page are,
// and how much paper is left round them, alike on every page of a scanned book.

import type { Book, BookPage, Box } from './book.ts'
import { newGray, type Gray } from './picture.ts'

// Darker than this is something on the paper.
const MARK = 225
// The page is looked at in squares of so many pixels, each of them marked if
// any pixel of it is.
const SQUARE = 8
// How far in from the edge what touches it may reach and still be the edge's
// own shadow, or the black round a scan, as a share of the page's longer
// side: less than a staff is high.
const EDGE = 0.02
// And how much of a side of the picture it runs along: a page's number or a
// finger that was cut close is shorter.
const EDGE_LONG = 0.5

// The number of steps each square is from the nearest that is `from`, along
// rows, columns, and diagonals.
function stepsFrom(from: Gray): Uint16Array {
  const { width, height, data } = from
  const steps = Uint16Array.from(data, (is) => (is ? 0 : 0xffff))
  let front = [...data.keys()].filter((at) => data[at])
  while (front.length > 0) {
    const next: number[] = []
    for (const at of front) {
      const step = (steps[at] ?? 0) + 1
      for (const near of nearTo(at, width, height)) {
        if ((steps[near] ?? 0) <= step) continue
        steps[near] = step
        next.push(near)
      }
    }
    front = next
  }
  return steps
}

function nearTo(at: number, width: number, height: number): number[] {
  const [x, y] = [at % width, Math.floor(at / width)]
  return [-1, 0, 1].flatMap((down) =>
    [-1, 0, 1]
      .filter(
        (across) =>
          x + across >= 0 &&
          x + across < width &&
          y + down >= 0 &&
          y + down < height,
      )
      .map((across) => at + down * width + across),
  )
}

// All that hangs together with a square, among the squares that are marked.
function heldTogether(marked: Gray, start: number, seen: Uint8Array): number[] {
  const found = [start]
  seen[start] = 1
  for (const at of found) {
    for (const near of nearTo(at, marked.width, marked.height)) {
      if (seen[near] || !marked.data[near]) continue
      seen[near] = 1
      found.push(near)
    }
  }
  return found
}

// The box round some of the squares of a page that is so many wide.
function boxOf(squares: number[], width: number): Box {
  const across = squares.map((at) => at % width)
  const down = squares.map((at) => Math.floor(at / width))
  const least = (all: number[]) => all.reduce((a, b) => Math.min(a, b))
  const most = (all: number[]) => all.reduce((a, b) => Math.max(a, b))
  return {
    left: least(across),
    top: least(down),
    right: most(across) + 1,
    bottom: most(down) + 1,
  }
}

function bothIn(one: Box, other: Box): Box {
  return {
    left: Math.min(one.left, other.left),
    top: Math.min(one.top, other.top),
    right: Math.max(one.right, other.right),
    bottom: Math.max(one.bottom, other.bottom),
  }
}

// The box round all that is on a page, but for what is only its edge: the
// shadow along it, the black round a scan, and what the page was photographed
// on, which `isPaper` tells, or gives nothing beyond the picture the page came
// as. A mark that reaches in from there is not the edge's, nor is a short one
// at the picture's rim. An empty page has no box.
export function contentOf(
  page: Gray,
  isPaper: (x: number, y: number) => boolean | undefined,
): Box | undefined {
  const width = Math.ceil(page.width / SQUARE)
  const height = Math.ceil(page.height / SQUARE)
  const marked = newGray(width, height)
  for (let y = 0; y < page.height; y += 1) {
    const row = Math.floor(y / SQUARE) * width
    for (let x = 0; x < page.width; x += 1) {
      if ((page.data[y * page.width + x] ?? 0) >= MARK) continue
      marked.data[row + Math.floor(x / SQUARE)] = 1
    }
  }
  // The rim of the picture that the page came as, with what is beyond it.
  const rim = newGray(width, height)
  const isOff = newGray(width, height)
  for (const at of rim.data.keys()) {
    const [x, y] = [at % width, Math.floor(at / width)]
    const paper = isPaper(x * SQUARE, y * SQUARE)
    if (paper === false) isOff.data[at] = 1
    const isLast = x === width - 1 || y === height - 1
    if (x === 0 || y === 0 || isLast || paper === undefined) rim.data[at] = 1
  }
  // What lies outside the paper, from there inwards.
  const outside = { ...rim, data: rim.data.slice() }
  const seenOff = new Uint8Array(width * height)
  for (const [at, isAtRim] of rim.data.entries()) {
    if (!isAtRim || !isOff.data[at] || seenOff[at]) continue
    for (const one of heldTogether(isOff, at, seenOff)) outside.data[one] = 1
  }
  const steps = stepsFrom(outside)
  const fromRim = stepsFrom(rim)
  const fromOff = stepsFrom(isOff)
  // Whether the picture is of paper up to its rim, and not of a sheet that lies
  // on something.
  const beside = [...fromRim.keys()].filter((at) => fromRim[at] === 1)
  const besideOff = beside.filter((at) => isOff.data[at])
  const isPaperToRim = besideOff.length < beside.length / 2
  const furthest = Math.ceil(Math.max(width, height) * EDGE)
  const seen = new Uint8Array(width * height)
  let box: Box | undefined
  for (const start of marked.data.keys()) {
    if (!marked.data[start] || seen[start]) continue
    const mark = heldTogether(marked, start, seen)
    const around = boxOf(mark, width)
    const isLong =
      around.right - around.left >= width * EDGE_LONG ||
      around.bottom - around.top >= height * EDGE_LONG
    // The paper then has no edge of its own there.
    const isCutClose =
      isPaperToRim &&
      !isLong &&
      mark.some((at) => (fromRim[at] ?? 0) <= 1) &&
      mark.every((at) => (fromOff[at] ?? 0) > furthest)
    const isEdge =
      !isCutClose &&
      mark.some((at) => (steps[at] ?? 0) <= 1) &&
      mark.every((at) => (steps[at] ?? 0) <= furthest)
    if (!isEdge) box = box ? bothIn(box, around) : around
  }
  return (
    box && {
      left: box.left * SQUARE,
      top: box.top * SQUARE,
      right: Math.min(page.width, box.right * SQUARE),
      bottom: Math.min(page.height, box.bottom * SQUARE),
    }
  )
}

// The paper left round what is on a page, as a share of how wide that is.
const MARGIN = 0.025
// A page whose music is this much wider or higher than most pages' does not
// set how large the others are shown, and is as large as it needs.
const LARGER = 1.1
// What is on a page is shown in the middle of at least this share of its width:
// a title alone fills no screen.
const NARROW = 0.6
// Two scans are of the same kind of sheet, and made alike, where one is no more
// than this much wider or higher than the other.
const AS_LARGE = 1.05

function usual(sizes: number[]): number {
  const middle =
    sizes.toSorted((a, b) => a - b)[Math.floor(sizes.length / 2)] ?? 0
  return Math.max(0, ...sizes.filter((size) => size <= middle * LARGER))
}

function isAsLarge(one: BookPage, other: BookPage): boolean {
  const isNear = (a: number, b: number) =>
    Math.max(a, b) <= Math.min(a, b) * AS_LARGE
  return isNear(one.width, other.width) && isNear(one.height, other.height)
}

// The part of a page that is shown among those that are `alike`: as large as
// theirs, with the music starting at the same place, and never less than all
// that was found on the page. One with nothing on it is as large as the rest.
function frameAmong(alike: BookPage[], page: BookPage): Box {
  const boxes = alike.flatMap(({ cleaned }) => cleaned?.content ?? [])
  const whole = { left: 0, top: 0, right: page.width, bottom: page.height }
  if (boxes.length === 0) return whole
  const width = Math.max(
    usual(boxes.map(({ left, right }) => right - left)),
    page.width * NARROW,
  )
  const height = usual(boxes.map(({ top, bottom }) => bottom - top))
  const margin = Math.round(width * MARGIN)
  const { left, top, right, bottom } = page.cleaned?.content ?? {
    ...whole,
    right: width,
    bottom: height,
  }
  const wide = Math.max(width, right - left)
  const isNarrow = right - left < page.width * NARROW
  const from = isNarrow ? (left + right - wide) / 2 : left
  return {
    left: Math.round(from) - margin,
    top: top - margin,
    right: Math.round(from + wide) + margin,
    bottom: top + Math.max(height, bottom - top) + margin,
  }
}

// The pages of a book, each cleaned one with the part of it that is shown. The
// pixels of a photo do not say how large its page is, so each is shown by what
// is on it alone. A page that is shown as it was is shown whole.
export function framed(pages: BookPage[], from: Book['from']): BookPage[] {
  return pages.map((page) => {
    if (!page.cleaned) return page
    const { width, height } = page
    if (page.asItWas) {
      return {
        ...page,
        frame: { left: 0, top: 0, right: width, bottom: height },
      }
    }
    const alike =
      from === 'photos' ? [page] : pages.filter((one) => isAsLarge(one, page))
    return { ...page, frame: frameAmong(alike, page) }
  })
}
