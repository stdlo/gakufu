// Making the paper white and the ink dark. What a pixel becomes goes by how
// light it is, and how light the pixels that touch it are, and by nothing
// else: not by how large a mark it is part of, so a dot is kept wherever a
// beam would be.

import { PAPER } from './paper.ts'
import { newGray, type Gray } from './picture.ts'

// How much darker than the paper a pixel is at least before it is anything
// but white, as a share of the paper, and at most, however coarse the
// paper's grain is: a pencil's faint line is about a tenth darker.
const LEAST_MARK = 0.03
const MOST_GRAIN = 0.09
// How many times its usual size the grain of the paper is taken for white, in
// a pixel by itself, and in the mean of nine, where it is far smaller: there
// a pencil's line shows that no pixel of it does alone.
const GRAINS = 2.5
const GRAINS_OF_NINE = 1.2
// Darker than this share of the paper is ink, by which it is judged how dark
// the ink is.
const INK = 0.6
// How much a mark between white and ink is darkened: a pencil's line is
// drawn darker than it is.
const DARKENING = 1.6

// What each lightness of an evened page becomes: that of a pixel, and that of
// the mean of nine.
export type Tones = { ofOne: Uint8Array; ofNine: Uint8Array }

// How many of every third pixel of a page have each lightness.
function countsOf({ data }: Gray): Uint32Array {
  const counts = new Uint32Array(256)
  for (let index = 0; index < data.length; index += 3) {
    const value = data[index] ?? 0
    counts[value] = (counts[value] ?? 0) + 1
  }
  return counts
}

// `music` is the page with nothing on it but what is on the paper, which says
// how dark the ink is: a black picture or a table is no ink.
export function tonesOf(even: Gray, music: Gray): Tones {
  const counts = countsOf(even)
  // The paper's own lightness is what most pixels have.
  let paper = PAPER
  for (let value = Math.round(PAPER * 0.8); value < 256; value += 1) {
    if ((counts[value] ?? 0) > (counts[paper] ?? 0)) paper = value
  }
  // The paper's grain is as large under that as over it, where there is no
  // ink among it.
  let spread = 0
  let count = 0
  for (let value = paper; value < 256; value += 1) {
    const many = counts[value] ?? 0
    spread += many * (value - paper) ** 2
    count += many
  }
  const grain = Math.sqrt(spread / Math.max(1, count)) / PAPER
  const black = inkIn(even === music ? counts : countsOf(music), paper)
  const becoming = (grains: number, least: number) => {
    const mark = Math.min(MOST_GRAIN, Math.max(least, grain * grains))
    const white = paper * (1 - mark)
    return Uint8Array.from(counts, (_, value) => {
      const light = Math.max(0, Math.min(1, (value - black) / (white - black)))
      return Math.round(255 * light ** DARKENING)
    })
  }
  return {
    ofOne: becoming(GRAINS, LEAST_MARK),
    // Darker than the grain ever is, there is a mark among the nine whose own
    // pixels show it. Those beside it stay as light as they are, or every
    // line would grow.
    ofNine: becoming(GRAINS_OF_NINE, LEAST_MARK / 2).map((light, value) =>
      value < paper * (1 - MOST_GRAIN) ? 255 : light,
    ),
  }
}

// How light the ink is: half of it is darker.
function inkIn(counts: Uint32Array, paper: number): number {
  const most = Math.floor(paper * INK)
  const dark = counts.subarray(0, most)
  const half = dark.reduce((sum, many) => sum + many, 0) / 2
  if (half === 0) return paper * (INK / 2)
  let sum = 0
  return dark.findIndex((many) => (sum += many) >= half)
}

// The picture with each pixel as dark as its own lightness makes it, or as that
// of the nine it is in the middle of does, if that is darker.
export function toned(picture: Gray, { ofOne, ofNine }: Tones): Gray {
  const { width, height, data } = picture
  const result = newGray(width, height)
  // Of each column, what the three pixels round the row come to.
  const threes = new Uint16Array(width)
  for (let y = 0; y < height; y += 1) {
    const row = y * width
    const above = y === 0 ? row : row - width
    const below = y === height - 1 ? row : row + width
    for (let x = 0; x < width; x += 1) {
      threes[x] =
        (data[above + x] ?? 0) + (data[row + x] ?? 0) + (data[below + x] ?? 0)
    }
    for (let x = 0; x < width; x += 1) {
      const here = threes[x] ?? 0
      const nine = (threes[x - 1] ?? here) + here + (threes[x + 1] ?? here)
      const alone = ofOne[data[row + x] ?? 0] ?? 0
      const among = ofNine[Math.round(nine / 9)] ?? 0
      result.data[row + x] = Math.min(alone, among)
    }
  }
  return result
}
