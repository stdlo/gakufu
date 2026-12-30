// A page's ink: which of the pixels of its picture are print and which are
// paper, told by the light round each, since a photo is lighter in one corner
// than in another.

import { newGray, type Colours, type Gray } from './picture.ts'

export type Ink = {
  width: number
  height: number
  // 1 for each pixel that is print, row by row from the top.
  at: Uint8Array
}

// The sides of the squares whose light is measured, in pixels, and how much
// darker than the paper of its square print is.
const SQUARE = 64
const DARKER = 0.8
// The paper's light is what this share of a square is no lighter than: most
// of any square of a page is paper.
const PAPER_SHARE = 0.6

// How light the paper is in each square of the picture.
function paperOf(light: Uint8Array, width: number, height: number) {
  const across = Math.ceil(width / SQUARE)
  const down = Math.ceil(height / SQUARE)
  const paper = new Uint8Array(across * down)
  for (let row = 0; row < down; row += 1) {
    for (let column = 0; column < across; column += 1) {
      const counts = new Uint32Array(256)
      const right = Math.min(width, (column + 1) * SQUARE)
      const bottom = Math.min(height, (row + 1) * SQUARE)
      let count = 0
      // Every other pixel each way is enough to know the paper by.
      for (let y = row * SQUARE; y < bottom; y += 2) {
        for (let x = column * SQUARE; x < right; x += 2) {
          const value = light[y * width + x] ?? 0
          counts[value] = (counts[value] ?? 0) + 1
          count += 1
        }
      }
      let value = 0
      let darker = counts[0] ?? 0
      while (value < 255 && darker < count * PAPER_SHARE) {
        value += 1
        darker += counts[value] ?? 0
      }
      paper[row * across + column] = value
    }
  }
  return { paper, across }
}

// How light each pixel of a picture in colour is.
export function lightOf({ width, height, data }: Colours): Gray {
  const light = newGray(width, height)
  for (let index = 0; index < light.data.length; index += 1) {
    const at = index * 4
    const red = data[at] ?? 0
    const green = data[at + 1] ?? 0
    const blue = data[at + 2] ?? 0
    light.data[index] = (red * 2 + green * 5 + blue) >> 3
  }
  return light
}

export function inkOf({ width, height, data: light }: Gray): Ink {
  const { paper, across } = paperOf(light, width, height)
  const ink = new Uint8Array(width * height)
  for (let y = 0; y < height; y += 1) {
    const row = Math.floor(y / SQUARE) * across
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x
      const nearby = paper[row + Math.floor(x / SQUARE)] ?? 0
      if ((light[index] ?? 0) < nearby * DARKER) ink[index] = 1
    }
  }
  return { width, height, at: ink }
}
