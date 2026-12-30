// Pages of music made for the tests, with every mark on them known, and what
// a scanner or a camera makes of them.

import type { Colours } from '../src/picture.ts'

export type Mark = { name: string; x: number; y: number; size: number }

// Numbers that look random and are the same in every run.
export function randomFrom(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

// How dark each pixel is, from 0, which is paper, to 1.
export class Page {
  width: number
  height: number
  dark: Float32Array
  // The small marks that must be found again.
  marks: Mark[] = []

  constructor(width: number, height: number) {
    this.width = width
    this.height = height
    this.dark = new Float32Array(width * height)
  }

  // Darkens each pixel of a box by how much of it `covers` says is inked.
  private ink(
    left: number,
    top: number,
    right: number,
    bottom: number,
    dark: number,
    covers: (x: number, y: number) => boolean,
  ): void {
    const fine = 4
    for (let y = Math.floor(top); y <= bottom; y += 1) {
      for (let x = Math.floor(left); x <= right; x += 1) {
        if (x < 0 || y < 0 || x >= this.width || y >= this.height) continue
        let count = 0
        for (let part = 0; part < fine * fine; part += 1) {
          const inX = x + ((part % fine) + 0.5) / fine
          const inY = y + (Math.floor(part / fine) + 0.5) / fine
          if (covers(inX, inY)) count += 1
        }
        const at = y * this.width + x
        const value = (dark * count) / (fine * fine)
        this.dark[at] = Math.max(this.dark[at] ?? 0, value)
      }
    }
  }

  // A line from one place to another, `thick` pixels thick.
  line(
    from: [number, number],
    to: [number, number],
    thick: number,
    dark = 1,
  ): void {
    const [x1, y1] = from
    const [x2, y2] = to
    const long = Math.hypot(x2 - x1, y2 - y1)
    this.ink(
      Math.min(x1, x2) - thick,
      Math.min(y1, y2) - thick,
      Math.max(x1, x2) + thick,
      Math.max(y1, y2) + thick,
      dark,
      (x, y) => {
        const along = ((x - x1) * (x2 - x1) + (y - y1) * (y2 - y1)) / long
        const off = ((x - x1) * (y2 - y1) - (y - y1) * (x2 - x1)) / long
        return along >= 0 && along <= long && Math.abs(off) <= thick / 2
      },
    )
  }

  // A round mark, or with `wide` an oval one.
  dot(x: number, y: number, size: number, dark = 1, wide = 1): void {
    const half = size / 2
    this.ink(
      x - half * wide,
      y - half,
      x + half * wide,
      y + half,
      dark,
      (atX, atY) => Math.hypot((atX - x) / wide, atY - y) <= half,
    )
  }

  mark(name: string, x: number, y: number, size: number, dark = 1): void {
    this.dot(x, y, size, dark)
    this.marks.push({ name, x, y, size })
  }
}

// A page of a practice book as it is printed: staves with a clef, notes with
// stems, beams, and barlines, and among them the small marks that a cleaning
// may take for dirt. `space` is the space between two staff lines in pixels,
// which is 20 in a scan of 300 dots an inch.
export function madePage(
  options: { space?: number; staves?: number; seed?: number } = {},
): Page {
  const { space = 10, staves = 8, seed = 1 } = options
  const random = randomFrom(seed)
  const page = new Page(space * 120, space * 170)
  const left = space * 10
  const right = space * 110
  const thin = space * 0.13
  for (let staff = 0; staff < staves; staff += 1) {
    const top = space * (16 + staff * 18)
    for (let line = 0; line < 5; line += 1) {
      const y = top + line * space
      page.line([left, y], [right, y], thin)
    }
    clef(page, left + space * 2, top, space)
    for (let bar = 0; bar < 4; bar += 1) {
      const start = left + space * (6 + bar * 23.5)
      const end = start + space * 23.5
      page.line([end, top], [end, top + 4 * space], space * 0.16)
      let last: [number, number] | undefined
      for (let note = 0; note < 8; note += 1) {
        const x = start + space * (2 + note * 2.7)
        const y = top + space * (0.5 * Math.floor(random() * 9))
        page.dot(x, y, space, 1, 1.25)
        const stem = y - space * 3.2
        page.line([x + space * 0.6, y], [x + space * 0.6, stem], space * 0.12)
        const here: [number, number] = [x + space * 0.6, stem]
        // A beam printed as thin as a worn plate leaves it.
        if (last && note % 2 === 1) page.line(last, here, space * 0.2)
        last = here
        const where = `staff ${staff + 1}, measure ${bar + 1}, note ${note + 1}`
        const kind = Math.floor(random() * 4)
        if (kind === 0) {
          // A dot that makes the note longer, and one that makes it short.
          page.mark(
            `dot, ${where}`,
            x + space * 1.2,
            y + space / 4,
            space * 0.3,
          )
        } else if (kind === 1) {
          page.mark(`staccato, ${where}`, x, y + space * 1.4, space * 0.25)
        }
      }
    }
  }
  return page
}

// A sign the same on every staff, high at its start and curled at its foot.
function clef(page: Page, x: number, top: number, space: number): void {
  page.line([x, top - space], [x + space * 0.4, top + 5 * space], space * 0.25)
  page.dot(x + space * 0.2, top + 3 * space, space * 2, 1)
  page.dot(x + space * 0.9, top - space * 0.3, space * 0.9, 1)
  page.dot(x - space * 0.2, top + 5.2 * space, space * 0.8, 1)
}

export type Seen = {
  // Degrees it is turned to the right.
  slant?: number
  // How far the lines of a page that is not flat rise in its middle, in
  // pixels, and how much the page narrows toward its top.
  curl?: number
  // The light in the darkest corner, as a share of that in the lightest.
  shadow?: number
  // The colour of the paper, and how coarse its grain is.
  paper?: [number, number, number]
  ink?: number
  grain?: number
  seed?: number
}

// Where a place on a page made by `madePage` is once it was `seen`.
export function placeSeen(
  page: { width: number; height: number },
  { slant = 0, curl = 0 }: Seen,
  x: number,
  y: number,
): [number, number] {
  const angle = (slant * Math.PI) / 180
  const across = x - page.width / 2
  const bent = curl * Math.cos((across / page.width) * Math.PI)
  const down = y - page.height / 2 - bent
  return [
    across * Math.cos(angle) - down * Math.sin(angle) + page.width / 2,
    across * Math.sin(angle) + down * Math.cos(angle) + page.height / 2,
  ]
}

// The page as a scanner or a camera has it.
export function seen(page: Page, options: Seen = {}): Colours {
  const { slant = 0, curl = 0, shadow = 1, grain = 0, seed = 7 } = options
  const { paper = [255, 255, 255], ink = 0 } = options
  const { width, height } = page
  const random = randomFrom(seed)
  const data = new Uint8ClampedArray(width * height * 4)
  const angle = (slant * Math.PI) / 180
  const darkAt = (x: number, y: number) => {
    const [left, top] = [Math.floor(x), Math.floor(y)]
    const at = (column: number, row: number) =>
      column < 0 || row < 0 || column >= width || row >= height
        ? 0
        : (page.dark[row * width + column] ?? 0)
    const [inX, inY] = [x - left, y - top]
    return (
      (at(left, top) * (1 - inX) + at(left + 1, top) * inX) * (1 - inY) +
      (at(left, top + 1) * (1 - inX) + at(left + 1, top + 1) * inX) * inY
    )
  }
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const across = x + 0.5 - width / 2
      const down = y + 0.5 - height / 2
      const flatX = across * Math.cos(angle) + down * Math.sin(angle)
      const flatY = down * Math.cos(angle) - across * Math.sin(angle)
      const bent = curl * Math.cos((flatX / width) * Math.PI)
      const dark = darkAt(
        flatX + width / 2 - 0.5,
        flatY + bent + height / 2 - 0.5,
      )
      const light = shadow + (1 - shadow) * (1 - (x / width + y / height) / 2)
      for (const [colour, level] of paper.entries()) {
        const noise = grain * (random() + random() + random() - 1.5) * 2
        const value = (level * (1 - dark) + ink * dark) * light * (1 + noise)
        data[(y * width + x) * 4 + colour] = value
      }
      data[(y * width + x) * 4 + 3] = 255
    }
  }
  return { width, height, data }
}
