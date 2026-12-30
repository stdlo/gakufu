// Cleaning a page that is a scan or a photo: its paper made even and white,
// its ink dark, and the page straight and the right way up. Nothing on it is
// ever taken for dirt: a speck stays, since it may be a dot.

import { bendOf, bendUpsideDown } from './bend.ts'
import type { Cleaning } from './book.ts'
import { contentOf } from './margins.ts'
import { evened, PAPER } from './paper.ts'
import {
  addedTurns,
  turned,
  type Colours,
  type Gray,
  type Turn,
} from './picture.ts'
import { lieOf, noLargerThan } from './slant.ts'
import { isUpsideDown, stavesOf, type Staff } from './staves.ts'
import {
  droop,
  placesBefore,
  straightened,
  type Straightening,
} from './straighten.ts'
import { toned, tonesOf } from './tone.ts'

export { framesOf } from './margins.ts'
export { sixteenGrays, type Packed } from './files.ts'
export type { Colours, Gray, Turn } from './picture.ts'

// How large a page is made to see how its lines bend, along its longer side.
const FINE = 1500
// A page that slants less than this, a twentieth of a degree, or two pixels
// from side to side in a scan, is straight, and none of its pixels is moved.
const LEAST_SLANT = 0.0009
// A page without a staff is a picture, as a cover in colour is, when more than
// this share of it is neither paper nor ink.
const PICTURE = 0.25

function isPicture({ data }: Gray): boolean {
  const between = data.reduce(
    (count, light) =>
      count + (light > PAPER * 0.3 && light < PAPER * 0.85 ? 1 : 0),
    0,
  )
  return between > data.length * PICTURE
}

// How to put the page straight, but for which way up it is. Lines that bend
// say little of how they slant on the whole until the bend is known, so the
// slant is put right by it and the bend looked for again.
function straightening(even: Gray, turn: Turn, slant: number): Straightening {
  const upright = turned(noLargerThan(FINE, even).small, turn)
  const { width, height } = upright
  let how: Straightening = { turn, width, height, slant, bend: [] }
  for (let time = 0; time < 2; time += 1) {
    const bend = bendOf(straightened(upright, { ...how, bend: [] }, PAPER))
    const drop = droop(bend, 1, 0) - droop(bend, -1, 0)
    how =
      time === 0
        ? { ...how, slant: how.slant + drop / width }
        : { ...how, bend }
  }
  if (Math.abs(how.slant) < LEAST_SLANT) how = { ...how, slant: 0 }
  const [wide, high] =
    turn % 2 === 0 ? [even.width, even.height] : [even.height, even.width]
  const by = wide / width
  return {
    ...how,
    width: wide,
    height: high,
    bend: how.bend.map((part) => part * by),
  }
}

// The box round the staves with room for the notes over and under them, which
// is on the page whatever its edges look like.
function aroundStaves(staves: Staff[]) {
  const room = 3
  return {
    left: Math.min(...staves.map(({ left, space }) => left - space)),
    right: Math.max(...staves.map(({ right, space }) => right + space)),
    top: Math.min(...staves.map(({ top, space }) => top - room * space)),
    bottom: Math.max(
      ...staves.map(({ bottom, space }) => bottom + room * space),
    ),
  }
}

// A page cleaned, and how. `asked` is how often it is to be turned to the
// right, where someone has said: otherwise the page itself says. A picture in
// colour has nothing to clean, and gives nothing.
export function cleanedPage(
  page: Colours,
  asked?: Turn,
): { picture: Gray; cleaning: Cleaning } | undefined {
  const { even, music, isPaper } = evened(page)
  const lie = lieOf(music)
  const turn = asked ?? (lie.isOnItsSide ? 1 : 0)
  // A page that is turned another way than its lines go has no slant to tell.
  const isAlong = (turn % 2 === 1) === lie.isOnItsSide
  let how = straightening(music, turn, isAlong ? lie.slant : 0)
  let picture = straightened(turned(even, turn), how, PAPER)
  const clear =
    music === even ? picture : straightened(turned(music, turn), how, PAPER)
  const staves = stavesOf(clear)
  if (staves.length === 0 && isPicture(even)) return undefined
  const isOnHead = asked === undefined && isUpsideDown(clear, staves)
  picture = toned(picture, tonesOf(even))
  if (isOnHead) {
    picture = turned(picture, 2)
    how = {
      ...how,
      turn: addedTurns(how.turn, 2),
      bend: bendUpsideDown(how.bend),
    }
  }
  const { width, height } = page
  const before = placesBefore(how)
  const found = contentOf(picture, (x, y) => {
    const [atX, atY] = unturned(before(x, y), how.turn, width, height)
    const isOnPage = atX >= 0 && atY >= 0 && atX < width && atY < height
    return isOnPage && isPaper(atX, atY)
  })
  const standing = isOnHead ? stavesUpsideDown(staves, picture) : staves
  const content =
    found && standing.length > 0
      ? around(found, aroundStaves(standing), picture)
      : found
  return { picture, cleaning: { ...how, ...(content && { content }) } }
}

type Edges = ReturnType<typeof aroundStaves>

function around(one: Edges, other: Edges, { width, height }: Gray): Edges {
  return {
    left: Math.max(0, Math.round(Math.min(one.left, other.left))),
    top: Math.max(0, Math.round(Math.min(one.top, other.top))),
    right: Math.min(width, Math.round(Math.max(one.right, other.right))),
    bottom: Math.min(height, Math.round(Math.max(one.bottom, other.bottom))),
  }
}

function stavesUpsideDown(staves: Staff[], page: Gray): Staff[] {
  return staves.map(({ top, bottom, left, right, space }) => ({
    space,
    top: page.height - bottom,
    bottom: page.height - top,
    left: page.width - right,
    right: page.width - left,
  }))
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

// Where a place on the cleaned page is on the page as it came, as the six
// numbers of a flat change of place, in the order a canvas takes them. How
// the page's lines bent is left out: the page as it was is shown bent.
export function placeAsItCame(
  cleaning: Cleaning,
): [number, number, number, number, number, number] {
  const { turn } = cleaning
  const [width, height] =
    turn % 2 === 0
      ? [cleaning.width, cleaning.height]
      : [cleaning.height, cleaning.width]
  const before = placesBefore({ ...cleaning, bend: [] })
  const cameFrom = (x: number, y: number) =>
    unturned(before(x, y), turn, width, height)
  const [atX, atY] = cameFrom(0, 0)
  const [rightX, rightY] = cameFrom(1, 0)
  const [downX, downY] = cameFrom(0, 1)
  return [rightX - atX, rightY - atY, downX - atX, downY - atY, atX, atY]
}
