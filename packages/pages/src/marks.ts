// What is written on the pages of a book by hand: a layer of its own, which
// never changes a page. A line is held as places on the page as it came, so
// that it stays beside the note it was written at however the page is cleaned,
// turned, or framed, and is as sharp at any size.

import {
  partsOf,
  type Book,
  type BookPage,
  type Box,
  type PagesPiece,
  type Part,
} from './book.ts'
import { turnedTo, unturned } from './picture.ts'
import { placesAfter, placesBefore } from './straighten.ts'

export type Point = { x: number; y: number }

export const INKS = ['black', 'red', 'blue'] as const
export type Ink = (typeof INKS)[number]

// The colour of each ink on light paper and on dark, where black is turned
// over as the music is.
export const INK_COLOURS: Record<Ink, { light: string; dark: string }> = {
  black: { light: '#1b1b1b', dark: '#f2f2f2' },
  red: { light: '#c2181f', dark: '#ff7a75' },
  blue: { light: '#1f4fc4', dark: '#8ab2ff' },
}

// One line, from where the pencil touched the page to where it was lifted.
export type Stroke = {
  // When it was written, in milliseconds and a random part of one. No two on a
  // page have the same, and a later one lies over the ones before it.
  id: number
  ink: Ink
  // How thick it is and the places it goes through, each across and then down:
  // all as shares of the width of the page as it came.
  width: number
  points: number[]
}

// How the places of a page that is shown are those of the page as it came.
export type Places = {
  // How wide the page as it came is, in the pixels of the page that is shown.
  width: number
  // From a place on the page that is shown to one on the page as it came.
  taken: (x: number, y: number) => Point
  // And from there to where it is shown.
  shown: (x: number, y: number) => Point
}

// `asItWas` is for a page that is shown as it was before it was cleaned, which
// is straight and turned, and still bent.
export function placesOn(page: BookPage, asItWas: boolean): Places {
  const { cleaned } = page
  if (!cleaned) {
    const { width } = page
    return {
      width,
      taken: (x, y) => ({ x: x / width, y: y / width }),
      shown: (x, y) => ({ x: x * width, y: y * width }),
    }
  }
  const { turn } = cleaned
  const [width, height] =
    turn % 2 === 0
      ? [cleaned.width, cleaned.height]
      : [cleaned.height, cleaned.width]
  const how = asItWas ? { ...cleaned, bend: [] } : cleaned
  const before = placesBefore(how)
  const after = placesAfter(how)
  return {
    width,
    taken: (x, y) => {
      const [cameX, cameY] = unturned(before(x, y), turn, width, height)
      return { x: cameX / width, y: cameY / width }
    },
    shown: (x, y) =>
      after(...turnedTo(x * width, y * width, turn, width, height)),
  }
}

// The points a line goes through, where they are shown.
export function pointsOf({ points }: Stroke, { shown }: Places): Point[] {
  return Array.from({ length: points.length / 2 }, (_, at) =>
    shown(points[at * 2] ?? 0, points[at * 2 + 1] ?? 0),
  )
}

// A line drawn smooth: from its start, each curve is pulled toward one of the
// places written and ends halfway to the next. A dot goes nowhere.
export type Curve = { start: Point; curves: { pull: Point; end: Point }[] }

export function curveThrough(places: Point[]): Curve | undefined {
  const [start] = places
  const last = places.at(-1)
  if (!start || !last) return undefined
  const curves = places.slice(1, -1).map((pull, at) => {
    const next = places[at + 2] ?? last
    return {
      pull,
      end: { x: (pull.x + next.x) / 2, y: (pull.y + next.y) / 2 },
    }
  })
  return { start, curves: [...curves, { pull: last, end: last }] }
}

function inTenths({ x, y }: Point): string {
  return `${Math.round(x * 10) / 10} ${Math.round(y * 10) / 10}`
}

// The curve as the `d` of an SVG path.
export function pathThrough(places: Point[]): string {
  const curve = curveThrough(places)
  if (!curve) return ''
  const curves = curve.curves.map(
    ({ pull, end }) => `Q${inTenths(pull)} ${inTenths(end)}`,
  )
  return `M${inTenths(curve.start)}${curves.join('')}`
}

// How far a place is from the nearest place on a line between two others.
function distanceTo(place: Point, from: Point, to: Point): number {
  const [x, y] = [to.x - from.x, to.y - from.y]
  const long = x * x + y * y
  const along =
    long === 0 ? 0 : ((place.x - from.x) * x + (place.y - from.y) * y) / long
  const share = Math.min(1, Math.max(0, along))
  return Math.hypot(place.x - from.x - share * x, place.y - from.y - share * y)
}

// Which side of a line a place is on: over nothing, or under it.
function sideOf(place: Point, from: Point, to: Point): number {
  return (
    (to.x - from.x) * (place.y - from.y) - (to.y - from.y) * (place.x - from.x)
  )
}

function isCrossed(a: Point, b: Point, c: Point, d: Point): boolean {
  return (
    sideOf(a, c, d) * sideOf(b, c, d) < 0 &&
    sideOf(c, a, b) * sideOf(d, a, b) < 0
  )
}

// Whether what goes from one place on the page as it came to another comes as
// near to a line as `reach`, which is a share of the page's width.
export function isTouched(
  { points, width }: Stroke,
  from: Point,
  to: Point,
  reach: number,
): boolean {
  const near = reach + width / 2
  for (let at = 0; at < points.length; at += 2) {
    const one = { x: points[at] ?? 0, y: points[at + 1] ?? 0 }
    // A dot, or the end of a line, is a line to itself.
    const next = {
      x: points[at + 2] ?? one.x,
      y: points[at + 3] ?? one.y,
    }
    if (
      distanceTo(one, from, to) <= near ||
      distanceTo(from, one, next) <= near ||
      distanceTo(to, one, next) <= near ||
      isCrossed(from, to, one, next)
    ) {
      return true
    }
  }
  return false
}

// What is written in a part of a page. A line is where it begins, so that on a
// page cut into pieces it is no more than one piece's.
export function strokesIn(
  { top, bottom }: Part,
  page: BookPage,
  strokes: readonly Stroke[],
): readonly Stroke[] {
  const isFromTop = top <= 0
  const isToFoot = bottom >= page.height
  if (isFromTop && isToFoot) return strokes
  const { shown } = placesOn(page, page.asItWas === true)
  return strokes.filter(({ points: [x = 0, y = 0] }) => {
    const down = shown(x, y).y
    return (isFromTop || down >= top) && (isToFoot || down < bottom)
  })
}

// Whether anything is written in a score that is pages, given the lines on each
// page of its book by the page's number.
export function isWrittenOn(
  piece: PagesPiece,
  book: Book,
  strokes: ReadonlyMap<number, readonly Stroke[]>,
): boolean {
  return partsOf(piece, book).some((part) => {
    const page = book.pages[part.page]
    if (!page) return false
    return strokesIn(part, page, strokes.get(page.number) ?? []).length > 0
  })
}

// The page with what is shown of it made as large as all that is written on it
// needs: a note in the margin may lie where the page's own margin was cut.
export function framedAround(
  page: BookPage,
  strokes: readonly Stroke[],
): BookPage {
  const places = placesOn(page, page.asItWas === true)
  const frame: Box = { ...page.frame }
  for (const stroke of strokes) {
    const half = (stroke.width * places.width) / 2
    for (const { x, y } of pointsOf(stroke, places)) {
      frame.left = Math.min(frame.left, x - half)
      frame.top = Math.min(frame.top, y - half)
      frame.right = Math.max(frame.right, x + half)
      frame.bottom = Math.max(frame.bottom, y + half)
    }
  }
  const isAsItWas =
    frame.left === page.frame.left &&
    frame.top === page.frame.top &&
    frame.right === page.frame.right &&
    frame.bottom === page.frame.bottom
  return isAsItWas ? page : { ...page, frame }
}
