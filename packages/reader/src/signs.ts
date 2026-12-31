// What a notation program drew on a page of a PDF: the signs of its music
// font, which are characters in the file, and its lines, beams, and curves.
// Every place is in the PDF's own unit, 1/72 inch, from the page's top left
// corner.

import { OPS, Util } from 'pdfjs-dist/legacy/build/pdf.mjs'
import type { PDFPageProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'

// A character of a music font, by its place in SMuFL, the standard that names
// the signs of one. A notehead stands with its middle at `y`, and an accidental
// at the height of the note it is for.
export type Sign = {
  code: number
  x: number
  y: number
  width: number
  // The size of the font, which is four times the gap between two staff lines
  // for all but small notes.
  size: number
}

// A straight line that goes along or up the page.
export type Line = { left: number; right: number; top: number; bottom: number }

// A filled shape with straight edges, as a beam is.
export type Beam = {
  left: number
  right: number
  // Its upper and its lower edge at a place between its two ends.
  edgesAt: (x: number) => [top: number, bottom: number]
}

// A tie or a slur, by its two ends.
export type Curve = { left: number; right: number; from: number; to: number }

export type Signs = {
  signs: Sign[]
  lines: Line[]
  beams: Beam[]
  curves: Curve[]
}

type Matrix = [number, number, number, number, number, number]
type Point = { x: number; y: number }

// SMuFL's signs are in the part of Unicode that is left to private use.
const SMUFL = { first: 0xe000, last: 0xf8ff }
// A line that leaves the level by less than this is level.
const LEVEL = 0.05

function numbersIn(value: unknown): number[] {
  // pdf.js gives a list of numbers as an array or as a typed one, which was
  // sent from its worker.
  return typeof value === 'object' && value !== null
    ? Object.values(value).filter((one) => typeof one === 'number')
    : []
}

function matrixOf(value: unknown): Matrix {
  const [a = 1, b = 0, c = 0, d = 1, e = 0, f = 0] = numbersIn(value)
  return [a, b, c, d, e, f]
}

function moved([a, b, c, d, e, f]: Matrix, x: number, y: number): Point {
  return { x: a * x + c * y + e, y: b * x + d * y + f }
}

// How many numbers follow each step of a path: a move, a line, a curve with
// two pulls, one with one pull, and its closing.
const STEP_NUMBERS = [2, 2, 6, 4, 0]
const FIRST_CURVED = 2
const CLOSING = 4

// The corners of a path, and whether it goes round any of them in a curve.
function pathOf(steps: number[], matrix: Matrix) {
  const points: Point[] = []
  let isCurved = false
  for (let at = 0; at < steps.length;) {
    const step = steps[at] ?? CLOSING
    const count = STEP_NUMBERS[step] ?? 0
    if (step !== CLOSING) {
      const [x = 0, y = 0] = steps.slice(at + count - 1, at + count + 1)
      points.push(moved(matrix, x, y))
      isCurved ||= step >= FIRST_CURVED
    }
    at += count + 1
  }
  return { points, isCurved }
}

function lineBetween(one: Point, other: Point): Line {
  return {
    left: Math.min(one.x, other.x),
    right: Math.max(one.x, other.x),
    top: Math.min(one.y, other.y),
    bottom: Math.max(one.y, other.y),
  }
}

function beamOf(points: Point[]): Beam {
  const xs = points.map(({ x }) => x)
  const [left, right] = [Math.min(...xs), Math.max(...xs)]
  const heightsAt = (end: number) =>
    points.filter(({ x }) => Math.abs(x - end) < 0.3).map(({ y }) => y)
  const [atLeft, atRight] = [heightsAt(left), heightsAt(right)]
  const between = (from: number, to: number, x: number) =>
    from + ((to - from) * (x - left)) / (right - left || 1)
  return {
    left,
    right,
    edgesAt: (x) => [
      between(Math.min(...atLeft), Math.min(...atRight), x),
      between(Math.max(...atLeft), Math.max(...atRight), x),
    ],
  }
}

// What pdf.js gives for each character of a text it shows, or a number: how
// far the next is moved back.
type Shown = { unicode?: string; width: number } | number

function isShown(value: unknown): value is Shown[] {
  return Array.isArray(value)
}

export async function signsOn(page: PDFPageProxy): Promise<Signs> {
  const found: Signs = { signs: [], lines: [], beams: [], curves: [] }
  const { fnArray, argsArray } = await page.getOperatorList()
  let drawing = {
    matrix: matrixOf(page.getViewport({ scale: 1 }).transform),
    size: 1,
  }
  const kept: (typeof drawing)[] = []
  // Where the text that is being shown stands: its own change of place, the
  // start of its line, and how far along that it has come.
  let text = { matrix: matrixOf([]), x: 0, y: 0, along: 0 }

  function show(characters: Shown[]) {
    const { size } = drawing
    const matrix = matrixOf(Util.transform(drawing.matrix, text.matrix))
    const [across, up, over, high] = matrix
    for (const character of characters) {
      if (typeof character === 'number') {
        text.along -= (character * size) / 1000
        continue
      }
      const width = (character.width * size) / 1000
      const code = character.unicode?.codePointAt(0) ?? 0
      if (code >= SMUFL.first && code <= SMUFL.last) {
        found.signs.push({
          code,
          ...moved(matrix, text.x + text.along, text.y),
          width: width * Math.hypot(across, up),
          size: size * Math.hypot(over, high),
        })
      }
      text.along += width
    }
  }

  function draw(how: unknown, steps: number[]) {
    const isFilled = how === OPS.fill || how === OPS.eoFill
    const isBoth = how === OPS.fillStroke || how === OPS.eoFillStroke
    if (!isFilled && !isBoth && how !== OPS.stroke) return
    const { points, isCurved } = pathOf(steps, drawing.matrix)
    const [first, second] = points
    if (!first || !second) return
    if (isCurved) {
      // There and back again: anything with more corners is a brace.
      if (points.length !== 3) return
      const [from, to] = first.x < second.x ? [first, second] : [second, first]
      found.curves.push({ left: from.x, right: to.x, from: from.y, to: to.y })
    } else if (how === OPS.stroke && points.length === 2) {
      found.lines.push(lineBetween(first, second))
    } else if (isFilled && points.length >= 4) {
      found.beams.push(beamOf(points))
    }
  }

  for (const [index, operator] of fnArray.entries()) {
    const values: unknown[] = argsArray[index] ?? []
    const [first, second] = values
    switch (operator) {
      case OPS.save:
        kept.push({ ...drawing })
        break
      case OPS.restore:
        drawing = kept.pop() ?? drawing
        break
      case OPS.transform:
        drawing.matrix = matrixOf(
          Util.transform(drawing.matrix, matrixOf(values)),
        )
        break
      case OPS.setFont:
        if (typeof second === 'number') drawing.size = second
        break
      case OPS.beginText:
        text = { matrix: matrixOf([]), x: 0, y: 0, along: 0 }
        break
      case OPS.setTextMatrix:
        text = { matrix: matrixOf(first), x: 0, y: 0, along: 0 }
        break
      case OPS.moveText: {
        const [x = 0, y = 0] = numbersIn(values)
        text = { ...text, x: text.x + x, y: text.y + y, along: 0 }
        break
      }
      case OPS.showText:
        if (isShown(first)) show(first)
        break
      case OPS.constructPath:
        if (Array.isArray(second)) draw(first, numbersIn(second[0]))
        break
    }
  }
  return found
}

export function isLevel({ top, bottom }: Line): boolean {
  return bottom - top < LEVEL
}

export function isUpright({ left, right }: Line): boolean {
  return right - left < LEVEL
}

// Whether a sign is one of a row of SMuFL's.
export function isIn(
  code: number,
  { first, last }: { first: number; last: number },
): boolean {
  return code >= first && code <= last
}

// What is drawn between two heights of a page.
export function signsBetween(
  { signs, lines, beams, curves }: Signs,
  top: number,
  bottom: number,
): Signs {
  const isBetween = (y: number) => y >= top && y < bottom
  return {
    signs: signs.filter(({ y }) => isBetween(y)),
    lines: lines.filter((line) => isBetween(line.top)),
    beams: beams.filter(({ left, edgesAt }) => isBetween(edgesAt(left)[0])),
    curves: curves.filter(({ from }) => isBetween(from)),
  }
}
