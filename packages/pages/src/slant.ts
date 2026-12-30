// How a page lies: which way its lines of music go, and by how much they
// slant. Staff lines are long, straight, and thin, so summed along their own
// direction the ink of a page falls into a few rows, and along any other it
// is spread over many.

import { reduced, type Gray } from './picture.ts'

// Lighter than this is no ink, on a page whose paper is made even.
const LEAST_INK = 45
const EVEN_PAPER = 220
// The steepest slant that is looked for, as the rise in pixels for each
// pixel across: about 14 degrees.
const STEEPEST = 0.25
// How large the page is made to be looked over whole, and to be looked at
// closely, along its longer side.
const COARSE = 500
const FINE = 1500
// How much clearer lines going down the page are than any going across it,
// for the page to be lying on its side.
const ON_ITS_SIDE = 1.3
// How much more the ink falls into rows than on a page of no lines, for there
// to be lines that say how the page slants.
const LEAST_CLEAR = 1.15
// How much of the page along each edge is left out, as a share of its longer
// side: the black round a scan is a line that says nothing of the music's.
const EDGE = 0.03

type Ink = { x: Float32Array; y: Float32Array; dark: Float32Array }

// The ink of a page, by its place from the page's middle.
function inkOf(page: Gray): Ink {
  const { width, height, data } = page
  const edge = longerSide(page) * EDGE
  const isInk = (at: number) => {
    if (EVEN_PAPER - (data[at] ?? 0) <= LEAST_INK) return false
    const [x, y] = [at % width, Math.floor(at / width)]
    return x >= edge && y >= edge && x < width - edge && y < height - edge
  }
  let count = 0
  for (let at = 0; at < data.length; at += 1) if (isInk(at)) count += 1
  const ink = {
    x: new Float32Array(count),
    y: new Float32Array(count),
    dark: new Float32Array(count),
  }
  let at = 0
  for (let index = 0; index < data.length; index += 1) {
    if (!isInk(index)) continue
    ink.x[at] = (index % width) - width / 2
    ink.y[at] = Math.floor(index / width) - height / 2
    ink.dark[at] = EVEN_PAPER - (data[index] ?? 0)
    at += 1
  }
  return ink
}

// How sharply the ink falls into rows that slant by so much. It is about 1
// where it does not at all.
function clearness(
  across: Float32Array,
  down: Float32Array,
  dark: Float32Array,
  slant: number,
  size: number,
): number {
  const rows = new Float32Array(size * 2)
  let sum = 0
  for (let index = 0; index < dark.length; index += 1) {
    const row = (down[index] ?? 0) - (across[index] ?? 0) * slant + size
    const whole = Math.floor(row)
    const value = dark[index] ?? 0
    // Between two rows, a pixel is part of each.
    rows[whole] = (rows[whole] ?? 0) + value * (1 - (row - whole))
    rows[whole + 1] = (rows[whole + 1] ?? 0) + value * (row - whole)
    sum += value
  }
  let squares = 0
  for (const row of rows) squares += row * row
  return (squares * size) / (sum * sum)
}

function steepestOf(
  score: (slant: number) => number,
  middle: number,
  reach: number,
  step: number,
): number {
  let best = middle
  let most = score(middle)
  for (let away = step; away <= reach; away += step) {
    for (const slant of [middle - away, middle + away]) {
      const found = score(slant)
      if (found > most) [best, most] = [slant, found]
    }
  }
  return best
}

export function longerSide({ width, height }: Gray): number {
  return Math.max(width, height)
}

// The page made no more than `most` pixels along its longer side.
export function noLargerThan(
  most: number,
  picture: Gray,
): { small: Gray; by: number } {
  const by = Math.max(1, Math.round(longerSide(picture) / most))
  return { small: reduced(picture, by), by }
}

export type Lie = { isOnItsSide: boolean; slant: number }

// How a page lies. `slant` is the rise of its lines, in pixels down for each
// pixel to the right, once it is turned upright if it lies on its side. A page
// with no lines to tell by has none of either. One that is known to be upright
// is only looked at for its slant.
export function lieOf(even: Gray, { isUpright = false } = {}): Lie {
  const coarse = noLargerThan(COARSE, even).small
  const ink = inkOf(coarse)
  if (ink.dark.length === 0) return { isOnItsSide: false, slant: 0 }
  const size = longerSide(coarse)
  const along = (slant: number) =>
    clearness(ink.x, ink.y, ink.dark, slant, size)
  // Lines that go down the page, once it is turned.
  const upended = (slant: number) =>
    clearness(ink.y, ink.x, ink.dark, -slant, size)
  const slantAcross = steepestOf(along, 0, STEEPEST, 0.005)
  const slantDown = steepestOf(upended, 0, STEEPEST, 0.005)
  const isOnItsSide =
    !isUpright &&
    upended(slantDown) > along(slantAcross) * ON_ITS_SIDE &&
    upended(slantDown) > upended(STEEPEST) * LEAST_CLEAR
  const rough = isOnItsSide ? slantDown : slantAcross
  const score = isOnItsSide ? upended : along
  const isClear =
    score(rough) > Math.max(score(STEEPEST), score(-STEEPEST), 1) * LEAST_CLEAR
  if (!isClear) return { isOnItsSide: false, slant: 0 }
  const fine = noLargerThan(FINE, even).small
  const close = inkOf(fine)
  const fineSize = longerSide(fine)
  const closely = (slant: number) =>
    isOnItsSide
      ? clearness(close.y, close.x, close.dark, -slant, fineSize)
      : clearness(close.x, close.y, close.dark, slant, fineSize)
  const nearer = steepestOf(closely, rough, 0.005, 0.001)
  return { isOnItsSide, slant: steepestOf(closely, nearer, 0.001, 0.0002) }
}
