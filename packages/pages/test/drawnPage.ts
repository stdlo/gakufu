// A page of music drawn in the pixels of a picture, as a scan of one would
// have it: staves, their bar lines, and print over them.

import { inkOf, lightOf } from '../src/ink.ts'
import { printedPage, type PrintedPage } from '../src/printedLines.ts'

// How far apart the lines of its staves are.
export const UNIT = 12
export const LEFT = 120
export const RIGHT = 1080
const WIDTH = 1200
const HEIGHT = 1600
const PAPER = 240
const PRINT = 20

export type End = 'final' | 'repeat' | 'other'

export type DrawnLine = {
  // Where its first staff's top line is.
  top: number
  staves?: number
  end?: End
  // What stands over its start: a number as high as a piece's, or as a
  // measure's.
  over?: 'name' | 'measure number'
  left?: number
}

// How far the top lines of two staves played together are apart.
const STAFF_APART = 9 * UNIT

export class Drawing {
  readonly light = new Uint8Array(WIDTH * HEIGHT).fill(PAPER)

  // Fills a box, from its left and its top.
  box(left: number, top: number, width: number, height: number): void {
    for (let y = top; y < top + height; y += 1) {
      this.light.fill(PRINT, y * WIDTH + left, y * WIDTH + left + width)
    }
  }

  // The bar lines a staff ends in, from its top line down.
  private end(top: number, end: End): void {
    if (end === 'other') {
      this.box(RIGHT - 2, top, 2, 4 * UNIT)
      return
    }
    this.box(RIGHT - 7, top, 7, 4 * UNIT)
    this.box(RIGHT - 14, top, 2, 4 * UNIT)
    if (end === 'final') return
    this.box(RIGHT - 24, top + 1.5 * UNIT - 2, 5, 5)
    this.box(RIGHT - 24, top + 2.5 * UNIT - 2, 5, 5)
  }

  line({ top, staves = 1, end = 'other', over, left = LEFT }: DrawnLine): void {
    for (let staff = 0; staff < staves; staff += 1) {
      const y = top + staff * STAFF_APART
      for (let line = 0; line < 5; line += 1) {
        this.box(left, y + line * UNIT, RIGHT - left, 2)
      }
      this.end(y, end)
      // Notes, as heads and stems.
      for (let x = left + 80; x < RIGHT - 60; x += 90) {
        this.box(x, y + 2 * UNIT, 14, 11)
        this.box(x + 12, y - UNIT, 2, 3 * UNIT)
      }
    }
    if (staves > 1) {
      this.box(left, top, 2, (staves - 1) * STAFF_APART + 4 * UNIT)
    }
    if (over === 'name') this.box(left + 4, top - 4 * UNIT, 9, 2 * UNIT)
    if (over === 'measure number') this.box(left + 4, top - 2 * UNIT, 6, UNIT)
  }

  // The page as it is found in a picture turned by `turned`, how far it falls
  // for each pixel across.
  printed(turned = 0): PrintedPage {
    const pixels = new Uint8ClampedArray(WIDTH * HEIGHT * 4).fill(255)
    for (let y = 0; y < HEIGHT; y += 1) {
      for (let x = 0; x < WIDTH; x += 1) {
        const fromX = Math.round(x + y * turned)
        const fromY = Math.round(y - x * turned)
        const isOn = fromX >= 0 && fromX < WIDTH && fromY >= 0 && fromY < HEIGHT
        const light = isOn ? this.light[fromY * WIDTH + fromX] : PAPER
        pixels.fill(
          light ?? PAPER,
          (y * WIDTH + x) * 4,
          (y * WIDTH + x) * 4 + 3,
        )
      }
    }
    return printedPage(
      inkOf(lightOf({ width: WIDTH, height: HEIGHT, data: pixels })),
    )
  }
}

export function pageOf(lines: DrawnLine[]): PrintedPage {
  const drawing = new Drawing()
  for (const line of lines) drawing.line(line)
  return drawing.printed()
}
