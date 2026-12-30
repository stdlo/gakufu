// The margins of cleaned pages: where the music and the words of a page are,
// and how much paper is left round them, alike on every page of a book.

import type { BookPage, Box } from './book.ts'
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

// The box round all that is on a page, but for what is only its edge: the
// shadow along it, the black round a scan, and what the page was photographed
// on, which `isPaper` tells. A mark that reaches in from there is not the
// edge's. An empty page has no box.
export function contentOf(
  page: Gray,
  isPaper: (x: number, y: number) => boolean,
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
  // What lies outside the paper, from the picture's edge inwards.
  const outside = newGray(width, height)
  const isOff = newGray(width, height)
  for (const at of isOff.data.keys()) {
    const [x, y] = [at % width, Math.floor(at / width)]
    if (!isPaper(x * SQUARE, y * SQUARE)) isOff.data[at] = 1
  }
  const seenOff = new Uint8Array(width * height)
  const isRim = (at: number) => {
    const [x, y] = [at % width, Math.floor(at / width)]
    return x === 0 || y === 0 || x === width - 1 || y === height - 1
  }
  for (const at of outside.data.keys()) {
    if (!isRim(at)) continue
    outside.data[at] = 1
    if (!isOff.data[at] || seenOff[at]) continue
    for (const one of heldTogether(isOff, at, seenOff)) outside.data[one] = 1
  }
  const steps = stepsFrom(outside)
  const furthest = Math.ceil(Math.max(width, height) * EDGE)
  const seen = new Uint8Array(width * height)
  let box: Box | undefined
  for (const start of marked.data.keys()) {
    if (!marked.data[start] || seen[start]) continue
    const mark = heldTogether(marked, start, seen)
    const isEdge =
      mark.some((at) => (steps[at] ?? 0) <= 1) &&
      mark.every((at) => (steps[at] ?? 0) <= furthest)
    if (isEdge) continue
    for (const at of mark) {
      const [x, y] = [at % width, Math.floor(at / width)]
      box = {
        left: Math.min(box?.left ?? x, x),
        top: Math.min(box?.top ?? y, y),
        right: Math.max(box?.right ?? x + 1, x + 1),
        bottom: Math.max(box?.bottom ?? y + 1, y + 1),
      }
    }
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
// A page with something narrower than this share of the usual, as a title
// alone, has it in the middle.
const NARROW = 0.6

function usual(sizes: number[]): number {
  const middle =
    sizes.toSorted((a, b) => a - b)[Math.floor(sizes.length / 2)] ?? 0
  return Math.max(0, ...sizes.filter((size) => size <= middle * LARGER))
}

// The part of each page that is shown: as large on every page, with the music
// starting at the same place, and never less than all that is on the page. A
// page with nothing on it is shown as large as the rest.
export function framesOf(contents: (Box | undefined)[]): Box[] {
  const boxes = contents.filter((box) => box !== undefined)
  const width = usual(boxes.map(({ left, right }) => right - left))
  const height = usual(boxes.map(({ top, bottom }) => bottom - top))
  const margin = Math.round(width * MARGIN)
  return contents.map((box) => {
    const { left, top, right, bottom } = box ?? {
      left: 0,
      top: 0,
      right: width,
      bottom: height,
    }
    const wide = Math.max(width, right - left)
    const isNarrow = right - left < width * NARROW
    const from = isNarrow ? (left + right - wide) / 2 : left
    return {
      left: Math.round(from) - margin,
      top: top - margin,
      right: Math.round(from + wide) + margin,
      bottom: top + Math.max(height, bottom - top) + margin,
    }
  })
}

// The pages of a book, each cleaned one with the part of it that is shown.
export function framed(pages: BookPage[]): BookPage[] {
  const frames = framesOf(
    pages
      .filter(({ cleaned }) => cleaned)
      .map(({ cleaned }) => cleaned?.content),
  )
  return pages.map((page) => {
    const frame = page.cleaned && frames.shift()
    return frame ? { ...page, frame } : page
  })
}
