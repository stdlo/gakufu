// Evening out the paper of a scan or a photo: the light on it, its shadows,
// and its own colour are divided out, so that all of it is as light, and
// only what is on the paper is darker.

import { inOne, isShade, lightenShades, LIGHT_COLOUR } from './marker.ts'
import { newGray, type Colours, type Gray } from './picture.ts'

// How light even paper is made. It is under the most a pixel holds, so that
// the grain of the paper is there on both sides of it.
export const PAPER = 220

// The paper is looked for in squares, so many along the shorter side of the
// page: each about as large as a notehead is wide.
const SQUARES = 80
// How many squares a black mark may be wide, or high, and still be told from
// a shadow: more than the thickest beam and the largest letter of a title.
const REACH = 3
// The share of a square's pixels that are darker than what is taken for its
// paper: half of a square may be ink and paper is still found.
const DARKER = 0.8
// Of the lightness that the lighter parts of a page have, the least that is
// still paper. What is darker is what the page lies on, or is printed black.
const LEAST_PAPER = 0.35
// How wide and high a coloured area is at least to be a marker's, as a share of
// a square: a pen's or a pencil's line is thinner.
const MARKER = 0.6
// The same for a gray one: a notehead is black, and smaller.
const SHADE = 1.5
// The light on the paper is taken as the same over so many rows.
const SAME_ROWS = 4

type Squares = { across: number; down: number; size: number }

function squaresOf({ width, height }: Colours): Squares {
  const size = Math.max(8, Math.round(Math.min(width, height) / SQUARES))
  return {
    size,
    across: Math.ceil(width / size),
    down: Math.ceil(height / size),
  }
}

// How light the paper is in each square, in one of the three colours.
function levels(
  { width, height, data }: Colours,
  { across, down, size }: Squares,
  colour: number,
): Float32Array {
  const found = new Float32Array(across * down)
  const counts = new Uint32Array(256)
  for (let row = 0; row < down; row += 1) {
    for (let column = 0; column < across; column += 1) {
      counts.fill(0)
      let count = 0
      const bottom = Math.min(height, (row + 1) * size)
      const right = Math.min(width, (column + 1) * size)
      for (let y = row * size; y < bottom; y += 2) {
        for (let x = column * size; x < right; x += 2) {
          const value = data[(y * width + x) * 4 + colour] ?? 0
          counts[value] = (counts[value] ?? 0) + 1
          count += 1
        }
      }
      let darker = 0
      let level = 0
      while (level < 255 && darker + (counts[level] ?? 0) <= count * DARKER) {
        darker += counts[level] ?? 0
        level += 1
      }
      found[row * across + column] = level
    }
  }
  return found
}

// Each square given the most, or the least, of those within reach of it.
function spread(
  values: Float32Array,
  { across, down }: Squares,
  pick: (one: number, other: number) => number,
): Float32Array {
  const pass = (from: Float32Array, step: number, isWithin: Within) =>
    from.map((value, index) => {
      let picked = value
      for (let away = -REACH; away <= REACH; away += 1) {
        const at = index + away * step
        if (isWithin(index, at)) picked = pick(picked, from[at] ?? picked)
      }
      return picked
    })
  type Within = (index: number, at: number) => boolean
  const inRow: Within = (index, at) =>
    Math.floor(index / across) === Math.floor(at / across)
  const inPage: Within = (_, at) => at >= 0 && at < across * down
  return pass(pass(values, 1, inRow), across, inPage)
}

function smoothed(
  values: Float32Array,
  { across, down }: Squares,
): Float32Array {
  return values.map((_, index) => {
    const row = Math.floor(index / across)
    const column = index % across
    let sum = 0
    let count = 0
    for (let y = Math.max(0, row - 1); y <= Math.min(down - 1, row + 1); y++) {
      for (
        let x = Math.max(0, column - 1);
        x <= Math.min(across - 1, column + 1);
        x += 1
      ) {
        sum += values[y * across + x] ?? 0
        count += 1
      }
    }
    return sum / count
  })
}

// How many times lighter the pixels of a row are to be made for the paper there
// to be even. Between the middles of the squares it goes evenly from the one
// to the next.
function lighterIn(
  level: Float32Array,
  { across, down, size }: Squares,
  row: number,
  lighter: Float32Array,
): void {
  const y = Math.max(0, Math.min(down - 1, (row + 0.5) / size - 0.5))
  const above = Math.floor(y)
  const below = Math.min(down - 1, above + 1)
  const levelAt = (column: number) => {
    const from = level[above * across + column] ?? 0
    const to = level[below * across + column] ?? 0
    return Math.max(1, from + (to - from) * (y - above))
  }
  const levels = Array.from({ length: across }, (_, column) => levelAt(column))
  for (let x = 0; x < lighter.length; x += 1) {
    const at = Math.max(0, Math.min(across - 1, (x + 0.5) / size - 0.5))
    const before = Math.floor(at)
    const from = levels[before] ?? 1
    const to = levels[Math.min(across - 1, before + 1)] ?? 1
    lighter[x] = PAPER / (from + (to - from) * (at - before))
  }
}

// Whether a page is of grays alone, as most scans are: one of the colours then
// says all.
function isWithoutColour({ data }: Colours): boolean {
  for (let at = 0; at < data.length; at += 4) {
    if (data[at] !== data[at + 1] || data[at] !== data[at + 2]) return false
  }
  return true
}

// The squares that are black through and through from the edge of the page
// inwards, as a scanner leaves round a page that does not fill its glass.
function blackEdge(
  level: Float32Array,
  { across, down }: Squares,
  least: number,
): Uint8Array {
  const black = new Uint8Array(level.length)
  const found: number[] = []
  const add = (at: number) => {
    if (black[at] || (level[at] ?? 0) >= least) return
    black[at] = 1
    found.push(at)
  }
  for (const at of level.keys()) {
    const [x, y] = [at % across, Math.floor(at / across)]
    if (x === 0 || y === 0 || x === across - 1 || y === down - 1) add(at)
  }
  for (const at of found) {
    if (at % across > 0) add(at - 1)
    if (at % across < across - 1) add(at + 1)
    if (at >= across) add(at - across)
    if (at < level.length - across) add(at + across)
  }
  return black
}

// How light the paper is in each square, in each of its colours, from how light
// all is there. It is never as dark as black print, which so stays dark, nor in
// a colour as dark as print has.
function paperIn(levels: Float32Array[], lightest: number[]): Float32Array[] {
  const shares = levels.map((level, at) =>
    level.map((light) => light / Math.max(1, lightest[at] ?? 1)),
  )
  const ofSquare = (square: number) => shares.map((share) => share[square] ?? 0)
  return shares.map((share, at) =>
    share.map((own, square) => {
      const all = ofSquare(square)
      const most = Math.max(...all)
      const isLight = meanOf(all) >= most * LIGHT_COLOUR
      const light = Math.max(LEAST_PAPER, isLight ? own : most)
      return light * (lightest[at] ?? 1)
    }),
  )
}

function meanOf(numbers: number[]): number {
  return numbers.reduce((sum, one) => sum + one, 0) / numbers.length
}

// The share of a page that is neither paper nor ink in the darkest of its
// colours.
function shareBetween(evens: Gray[], pixels: number): number {
  let count = 0
  for (let at = 0; at < pixels; at += 1) {
    let least = 255
    for (const { data } of evens) least = Math.min(least, data[at] ?? 0)
    if (least > PAPER * 0.3 && least < PAPER * 0.85) count += 1
  }
  return count / pixels
}

// The page with its paper even at `PAPER`. `isPaper` says of each place of the
// page whether paper is there at all, and not what the page was photographed
// on or the black round a scan. `music` is the page to look for staves on, with
// nothing on it but what is on the paper. `between` is how much of the page is
// neither paper nor ink.
export function evened(page: Colours): {
  even: Gray
  music: Gray
  between: number
  isPaper: (x: number, y: number) => boolean
} {
  const { width, height, data } = page
  const squares = squaresOf(page)
  const { across, size } = squares
  const colours = isWithoutColour(page) ? [0] : [0, 1, 2]
  const plain = colours.map((colour) => levels(page, squares, colour))
  // What is darker than all within reach of it is a mark on the paper, and is
  // given the paper's lightness.
  const filled = plain.map((level) =>
    spread(spread(level, squares, Math.max), squares, Math.min),
  )
  const lightest = filled.map(
    (level) => level.toSorted()[Math.floor(level.length * 0.9)] ?? 0,
  )
  const paper = paperIn(filled, lightest).map((level) =>
    smoothed(level, squares),
  )
  const lighter = new Float32Array(width)
  const evens = paper.map((level, at) => {
    const colour = colours[at] ?? 0
    const even = newGray(width, height)
    for (let y = 0; y < height; y += 1) {
      if (y % SAME_ROWS === 0) lighterIn(level, squares, y, lighter)
      for (let x = 0; x < width; x += 1) {
        const index = y * width + x
        const light = (data[index * 4 + colour] ?? 0) * (lighter[x] ?? 0)
        even.data[index] = Math.min(255, light)
      }
    }
    return even
  })
  const between = shareBetween(evens, width * height)
  const [red = newGray(width, height), green, blue] = evens
  const span = Math.round(size * MARKER)
  const even = green && blue ? inOne(red, green, blue, span) : red
  // Green is most of how light a colour looks.
  const most = green ? 1 : 0
  const isShaded = plain[most]?.some((light, at) =>
    isShade(light / Math.max(1, paper[most]?.[at] ?? 1)),
  )
  if (isShaded) lightenShades(even, PAPER, Math.round(size * SHADE))
  const seen = smoothed(filled[most] ?? new Float32Array(), squares)
  const least = (lightest[most] ?? 0) * LEAST_PAPER
  const black = blackEdge(plain[most] ?? new Float32Array(), squares, least)
  const off = seen.map((level, at) => (level < least || black[at] ? 1 : 0))
  const isPaper = (x: number, y: number) =>
    off[Math.floor(y / size) * across + Math.floor(x / size)] === 0
  return {
    even,
    music: onPaper(even, off, squares),
    between,
    isPaper,
  }
}

// The page with what is off its paper made as light as paper, and the squares
// beside it, which are partly off it.
function onPaper(even: Gray, off: Float32Array, squares: Squares): Gray {
  if (!off.includes(1)) return even
  const { across, down, size } = squares
  const { width, height } = even
  const music = { width, height, data: even.data.slice() }
  for (const [at, isOff] of off.entries()) {
    if (isOff === 0) continue
    const [column, row] = [at % across, Math.floor(at / across)]
    const left = Math.max(0, column - 1) * size
    const right = Math.min(width, Math.min(across, column + 2) * size)
    const bottom = Math.min(height, Math.min(down, row + 2) * size)
    for (let y = Math.max(0, row - 1) * size; y < bottom; y += 1) {
      music.data.fill(PAPER, y * width + left, y * width + right)
    }
  }
  return music
}
