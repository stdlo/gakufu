// Where each pixel of a straightened page comes from on the page as it was.

import { newGray, type Gray, type Turn } from './picture.ts'

// How a page was put straight. `turn` came first. `width` and `height` are
// those of the page then, which is what its lines slant and bend on.
export type Straightening = {
  turn: Turn
  width: number
  height: number
  // The rise of its lines, in pixels down for each pixel to the right.
  slant: number
  // How its lines still bend once they no longer slant, as a photo's do: how
  // far each place is down from where its line crosses the page's middle. See
  // `droop`.
  bend: number[]
}

// How far down a bent line is at a place on the page, from where it crosses
// the page's middle. The place is given from -1 to 1 across and down.
export function droop(bend: number[], x: number, y: number): number {
  const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0] = bend
  return x * (a + d * y + x * (b + e * y + x * (c + f * y)))
}

// The size of the page once it is straight: a slanting page takes more room,
// and none of it is cut off.
export function straightSize(page: Straightening): {
  width: number
  height: number
} {
  const angle = Math.abs(Math.atan(page.slant))
  const { width, height } = page
  const most = Math.max(
    ...[-1, 1].flatMap((x) =>
      [-1, 0, 1].map((y) => Math.abs(droop(page.bend, x, y))),
    ),
  )
  return {
    width: Math.ceil(width * Math.cos(angle) + height * Math.sin(angle)),
    height: Math.ceil(
      height * Math.cos(angle) + width * Math.sin(angle) + 2 * most,
    ),
  }
}

// Tells where a place on the straight page is on the page as it was turned.
export function placesBefore(
  page: Straightening,
): (x: number, y: number) => { x: number; y: number } {
  const size = straightSize(page)
  const angle = Math.atan(page.slant)
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  return (x, y) => {
    const across = x - size.width / 2
    const straight = y - size.height / 2
    const down =
      straight +
      droop(page.bend, across / (page.width / 2), straight / (page.height / 2))
    return {
      x: across * cos - down * sin + page.width / 2,
      y: across * sin + down * cos + page.height / 2,
    }
  }
}

// How often a place is looked for again, each time from where the bend is at
// the place last found. A bend is slight, so a few times are plenty.
const LOOKS = 8

// Tells where a place on the page as it was turned is on the straight page:
// what `placesBefore` takes back.
export function placesAfter(
  page: Straightening,
): (x: number, y: number) => { x: number; y: number } {
  const size = straightSize(page)
  const angle = Math.atan(page.slant)
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  return (x, y) => {
    const [fromX, fromY] = [x - page.width / 2, y - page.height / 2]
    const across = fromX * cos + fromY * sin
    const down = fromY * cos - fromX * sin
    let straight = down
    for (let look = 0; look < LOOKS; look += 1) {
      straight =
        down -
        droop(
          page.bend,
          across / (page.width / 2),
          straight / (page.height / 2),
        )
    }
    return { x: across + size.width / 2, y: straight + size.height / 2 }
  }
}

// The page made straight, with `ground` where the page as it was has nothing.
// It is always a picture of its own.
export function straightened(
  picture: Gray,
  page: Straightening,
  ground: number,
): Gray {
  const isStraight = page.slant === 0 && page.bend.length === 0
  if (isStraight) return { ...picture, data: picture.data.slice() }
  const { width, height } = straightSize(page)
  const result = newGray(width, height)
  const from = picture.data
  const wide = picture.width
  const [lastX, lastY] = [wide - 1, picture.height - 1]
  const angle = Math.atan(page.slant)
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  const [middleX, middleY] = [page.width / 2 - 0.5, page.height / 2 - 0.5]
  // How far down each column is bent in the page's middle, and how much more
  // at its foot: between the two it goes evenly.
  const acrossOf = (column: number) => column + 0.5 - width / 2
  const bentAt = (y: number) =>
    Float64Array.from({ length: width }, (_, column) =>
      droop(page.bend, acrossOf(column) / (page.width / 2), y),
    )
  const inMiddle = bentAt(0)
  const atFoot = bentAt(1)
  for (let row = 0; row < height; row += 1) {
    const straight = row + 0.5 - height / 2
    const y = straight / (page.height / 2)
    for (let column = 0; column < width; column += 1) {
      const across = acrossOf(column)
      const middle = inMiddle[column] ?? 0
      const down = straight + middle + ((atFoot[column] ?? 0) - middle) * y
      const atX = across * cos - down * sin + middleX
      const atY = across * sin + down * cos + middleY
      const index = row * width + column
      if (atX < 0 || atY < 0 || atX >= lastX || atY >= lastY) {
        result.data[index] = ground
        continue
      }
      // As light as the four pixels it falls between, each by how near it is.
      const left = Math.floor(atX)
      const top = Math.floor(atY)
      const at = top * wide + left
      const [inX, inY] = [atX - left, atY - top]
      const upper = (from[at] ?? 0) * (1 - inX) + (from[at + 1] ?? 0) * inX
      const lower =
        (from[at + wide] ?? 0) * (1 - inX) + (from[at + wide + 1] ?? 0) * inX
      result.data[index] = upper * (1 - inY) + lower * inY + 0.5
    }
  }
  return result
}
