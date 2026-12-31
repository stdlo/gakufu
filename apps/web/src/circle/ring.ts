// Where the choices of a circle stand, and which of them a finger means.

export type Point = { x: number; y: number }

// The eight places of a circle, by the points of the compass, clockwise from
// the top. A choice has one of them for good, so that a hand learns the way.
export const WAYS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const
export type Way = (typeof WAYS)[number]

// How far the choices stand from the middle, in CSS pixels, and how far from
// there a finger still means none of them.
export const RADIUS = 76
export const MIDDLE = 30
// How far across and up and down a circle reaches, with the words outside it,
// and how far its plate does alone.
const REACH = { x: 160, y: 126 }
const PLATE_REACH = 112
// How far from the middle of its button a finger is on a choice. The buttons
// stand further apart than twice that, so between two it is on neither.
const ON_CHOICE = 28
// How far the plate goes from the middle. A slide that goes further than that
// from where it began is a scroll.
const RIM = 106
// A slide that has begun by now, in milliseconds after a circle opens, is by
// someone who knows the way: to see it open takes about half as long, and to
// find a word on it takes longer.
const KNOWN_MS = 500
// How far off the direction of a choice, in eighths of a circle, a slide still
// goes to it. Between two it goes to neither.
const ASIDE = 0.4

export function placeOf(way: Way): Point {
  const angle = (WAYS.indexOf(way) * Math.PI) / 4
  return { x: Math.sin(angle) * RADIUS, y: -Math.cos(angle) * RADIUS }
}

export type Screen = {
  left: number
  top: number
  right: number
  bottom: number
}

// The place across a circle from another, which the way back takes.
export function across(way: Way): Way {
  return WAYS[(WAYS.indexOf(way) + 4) % 8] ?? way
}

function within(value: number, from: number, to: number): number {
  // On a screen too small for the circle it is in the middle.
  return from > to ? (from + to) / 2 : Math.min(to, Math.max(from, value))
}

// The middle of a circle opened at a point: there, or as far in from the edges
// of the screen as it takes to be seen whole. One round a finger stays round
// it for as long as its plate is whole, and its words give way at that side;
// one at its usual place has the room for all of them.
export function middleFor(
  at: Point,
  screen: Screen,
  isRoundFinger: boolean,
): Point {
  const reach = isRoundFinger ? PLATE_REACH : REACH.x
  return {
    x: within(at.x, screen.left + reach, screen.right - reach),
    y: within(at.y, screen.top + REACH.y, screen.bottom - REACH.y),
  }
}

// The sides of a circle at which the words beside it have no room on the screen.
export function tightSides(
  middle: Point,
  screen: Screen,
): { left: boolean; right: boolean } {
  return {
    left: middle.x - REACH.x < screen.left,
    right: middle.x + REACH.x > screen.right,
  }
}

export function between(from: Point, to: Point): Point & { away: number } {
  const x = to.x - from.x
  const y = to.y - from.y
  return { x, y, away: Math.hypot(x, y) }
}

export function awayFrom(from: Point, to: Point): number {
  return between(from, to).away
}

// How far apart two directions are, in eighths of a circle.
function apart(one: number, other: number): number {
  const turned = Math.abs(one - other) % 8
  return Math.min(turned, 8 - turned)
}

// A direction in eighths of a circle, clockwise from the top.
function heading({ x, y }: Point): number {
  return ((Math.atan2(x, -y) * 4) / Math.PI + 8) % 8
}

// The choice in a direction, or none between two of them.
export function towards(to: Point, ways: Way[]): Way | undefined {
  const from = heading(to)
  return ways.find((way) => apart(WAYS.indexOf(way), from) <= ASIDE)
}

// The choice a place on a circle is on, or none in the middle, between two, and
// beside them all.
export function choiceAt(
  at: Point,
  middle: Point,
  ways: Way[],
): Way | undefined {
  const from = between(middle, at)
  return ways.find((way) => awayFrom(placeOf(way), from) <= ON_CHOICE)
}

// The finger that opened a circle, from when both met. It is `resting` until it
// has gone somewhere. `known` is a slide by someone who knows the way, which
// goes by its direction alone wherever the circle had to move to, and only
// where `mayKnow` lets one be. `looking` is one by someone who reads the
// circle, which goes by where the finger is on it. `start` is where it met the
// circle that is open now, and `began` where it came down, before a choice's own
// circle opened.
export type Slide = {
  middle: Point
  began: Point
  start: Point
  since: number
  mayKnow: boolean
  kind: 'resting' | 'known' | 'looking'
}

export function startSlide(
  at: Point,
  middle: Point,
  time: number,
  mayKnow: boolean,
): Slide {
  return {
    middle,
    began: at,
    start: at,
    since: time,
    mayKnow,
    kind: 'resting',
  }
}

export function slideOn(slide: Slide, at: Point, time: number): Slide {
  if (slide.kind !== 'resting' || awayFrom(slide.start, at) < MIDDLE) {
    return slide
  }
  const isKnown = slide.mayKnow && time - slide.since <= KNOWN_MS
  return { ...slide, kind: isKnown ? 'known' : 'looking' }
}

// The choice a finger means, or nothing while it rests, and where it began. To
// the hand that is the middle, also where the circle had to move away from it,
// or another has opened since, and has a choice there.
export function meant(slide: Slide, at: Point, ways: Way[]): Way | undefined {
  const gone = between(slide.start, at)
  const isBack = awayFrom(slide.began, at) < MIDDLE
  if (slide.kind === 'resting' || gone.away < MIDDLE || isBack) return undefined
  if (slide.kind === 'looking') return choiceAt(at, slide.middle, ways)
  return gone.away > RIM ? undefined : towards(gone, ways)
}

// Whether a tap is on a circle that stays open, and not on the page round it.
export function isOnCircle(at: Point, middle: Point): boolean {
  return awayFrom(middle, at) <= RIM
}
