// The pictures the cleaning works on, as plain arrays of numbers, so that it
// runs the same in a worker and in a test.

// A picture as a canvas gives it: red, green, blue, and alpha for each pixel.
export type Colours = {
  width: number
  height: number
  data: Uint8ClampedArray
}

// A picture of one number a pixel: how light it is.
export type Gray = { width: number; height: number; data: Uint8Array }

export function newGray(width: number, height: number): Gray {
  return { width, height, data: new Uint8Array(width * height) }
}

// How often a picture is turned a quarter to the right to stand upright.
export type Turn = 0 | 1 | 2 | 3

export function addedTurns(one: number, other: number): Turn {
  return ((one + other) % 4) as Turn
}

// The picture turned by quarters to the right. No pixel is changed.
export function turned(picture: Gray, turn: Turn): Gray {
  const { width, height, data } = picture
  if (turn === 0) return picture
  if (turn === 2) return { width, height, data: data.toReversed() }
  const result = newGray(height, width)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const value = data[y * width + x] ?? 0
      const at =
        turn === 1
          ? x * height + (height - 1 - y)
          : (width - 1 - x) * height + y
      result.data[at] = value
    }
  }
  return result
}

// Where a place on a page that was turned is on the page as it came, whose
// size is given.
export function unturned(
  { x, y }: { x: number; y: number },
  turn: Turn,
  width: number,
  height: number,
): [number, number] {
  if (turn === 1) return [y, height - x]
  if (turn === 2) return [width - x, height - y]
  if (turn === 3) return [width - y, x]
  return [x, y]
}

// Where a place on the page as it came, whose size is given, is once the page
// was turned: what `unturned` takes back.
export function turnedTo(
  x: number,
  y: number,
  turn: Turn,
  width: number,
  height: number,
): [number, number] {
  if (turn === 1) return [height - y, x]
  if (turn === 2) return [width - x, height - y]
  if (turn === 3) return [y, width - x]
  return [x, y]
}

// The picture with each square of `by` pixels made one, of their mean.
export function reduced(picture: Gray, by: number): Gray {
  if (by === 1) return picture
  const width = Math.floor(picture.width / by)
  const height = Math.floor(picture.height / by)
  const result = newGray(width, height)
  const sums = new Uint32Array(width)
  for (let y = 0; y < height; y += 1) {
    sums.fill(0)
    for (let row = y * by; row < (y + 1) * by; row += 1) {
      let at = row * picture.width
      for (let x = 0; x < width; x += 1) {
        let sum = 0
        for (let step = 0; step < by; step += 1) sum += picture.data[at++] ?? 0
        sums[x] = (sums[x] ?? 0) + sum
      }
    }
    for (let x = 0; x < width; x += 1) {
      result.data[y * width + x] = (sums[x] ?? 0) / (by * by)
    }
  }
  return result
}
