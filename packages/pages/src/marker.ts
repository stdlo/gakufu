// Making one gray picture of a page's red, green, and blue, in which what a
// marker went over can still be read.

import { newGray, type Gray } from './picture.ts'

// A pixel is coloured where the darkest of its red, green, and blue is no more
// than this share of the lightest.
const COLOURED = 0.8
// How light a colour looks at least, beside the lightest of its red, green, and
// blue, for it to be a marker's or a coloured light's. Darker ones are printed.
export const LIGHT_COLOUR = 0.62
// How light a marked area is made, as a share of the paper: more than its
// colour looks, and at least so much. What is on it is read through it, and
// where the marker went can still be told.
const LIGHTENED = 1.1
const LEAST_LIGHT = 0.9
// The same for an area that is printed in a darker colour, on which there may
// be white as well as black, and for one that is gray. What is darker than the
// second is black.
const SHADED = 0.8
const BLACK = 0.4

// Makes each pixel as light as the lightest of those from it to `span` further
// on in its row and in its column.
function lighten({ width, height, data }: Gray, span: number): void {
  for (let reach = 1; reach < span;) {
    const by = Math.min(reach, span - reach)
    for (let y = 0; y < height; y += 1) {
      const end = (y + 1) * width - by
      for (let at = y * width; at < end; at += 1) {
        const other = data[at + by] ?? 0
        if (other > (data[at] ?? 0)) data[at] = other
      }
    }
    const down = by * width
    for (let at = 0; at < data.length - down; at += 1) {
      const other = data[at + down] ?? 0
      if (other > (data[at] ?? 0)) data[at] = other
    }
    reach += by
  }
}

// What a page is without all that is darker than what is round it and is
// narrower or lower than `span`.
function groundOf(page: Gray, span: number): Uint8Array {
  const ground = { ...page, data: page.data.slice() }
  const { data } = ground
  // The second time the page is upside down with black for white, so that what
  // is dark grows back to where it was.
  for (let time = 0; time < 2; time += 1) {
    lighten(ground, span)
    data.reverse()
    for (let at = 0; at < data.length; at += 1) data[at] = 255 - (data[at] ?? 0)
  }
  return data
}

// How light an area is made whose colour looks so light, both beside the
// lightest of its red, green, and blue.
function lightened(looks: number): number {
  if (looks < LIGHT_COLOUR) return SHADED
  return Math.min(1, Math.max(LEAST_LIGHT, looks * LIGHTENED))
}

// The page as light as its three colours are on the whole, so that red ink, a
// blue pencil, and a yellow one are all darker than the paper. An area at least
// `span` wide and high that is in a colour is lightened, and all that is on it
// by as much, since a marker goes over notes. Only its colour is, and not what
// is black or gray, however large.
export function inOne(red: Gray, green: Gray, blue: Gray, span: number): Gray {
  const one = newGray(red.width, red.height)
  let coloured = 0
  for (let at = 0; at < one.data.length; at += 1) {
    const r = red.data[at] ?? 0
    const g = green.data[at] ?? 0
    const b = blue.data[at] ?? 0
    one.data[at] = (r + g + b) / 3
    if (Math.min(r, g, b) < Math.max(r, g, b) * COLOURED) coloured += 1
  }
  if (coloured < span * span) return one
  const underRed = groundOf(red, span)
  const underGreen = groundOf(green, span)
  const underBlue = groundOf(blue, span)
  for (let at = 0; at < one.data.length; at += 1) {
    const r = underRed[at] ?? 0
    const g = underGreen[at] ?? 0
    const b = underBlue[at] ?? 0
    const most = Math.max(r, g, b)
    if (most === 0) continue
    const looks = (r + g + b) / 3 / most
    const light = ((one.data[at] ?? 0) * lightened(looks)) / looks
    one.data[at] = Math.min(255, light)
  }
  return one
}

// Whether an area is gray that is so light, as a share of the paper.
export function isShade(light: number): boolean {
  return light > BLACK && light < SHADED
}

// Lightens each gray area of a page that is at least `span` wide and high, with
// all that is on it: a marker is gray on a scan of grays.
export function lightenShades(page: Gray, paper: number, span: number): void {
  const ground = groundOf(page, span)
  for (let at = 0; at < ground.length; at += 1) {
    const light = ground[at] ?? 0
    if (!isShade(light / paper)) continue
    const lighter = ((page.data[at] ?? 0) * SHADED * paper) / light
    page.data[at] = Math.min(255, lighter)
  }
}
