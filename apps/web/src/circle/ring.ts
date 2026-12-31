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
// How far across and up and down a circle reaches, with the words outside it.
const REACH = { x: 160, y: 126 }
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
// How far off its direction a slide still goes straight on, and how far it goes
// on after it has turned before the turn is meant.
const STRAIGHT = 0.8
const TURN = 26
// From here on it goes back where it came from.
const BACK = 3.2

export function placeOf(way: Way): Point {
  const angle = (WAYS.indexOf(way) * Math.PI) / 4
  return { x: Math.sin(angle) * RADIUS, y: -Math.cos(angle) * RADIUS }
}

type Screen = { left: number; top: number; right: number; bottom: number }

function within(value: number, from: number, to: number): number {
  // On a screen too small for the circle it is in the middle.
  return from > to ? (from + to) / 2 : Math.min(to, Math.max(from, value))
}

// The middle of a circle opened at a point: there, or as far in from the edges
// of the screen as it takes to be seen whole.
export function middleFor(at: Point, screen: Screen): Point {
  return {
    x: within(at.x, screen.left + REACH.x, screen.right - REACH.x),
    y: within(at.y, screen.top + REACH.y, screen.bottom - REACH.y),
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
// circle opened. `far` is where a known slide has got to along its first
// direction, from which it may turn.
export type Slide = {
  middle: Point
  began: Point
  start: Point
  since: number
  mayKnow: boolean
  kind: 'resting' | 'known' | 'looking'
  far: Point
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
    far: at,
  }
}

export function slideOn(slide: Slide, at: Point, time: number): Slide {
  if (slide.kind === 'resting') {
    if (awayFrom(slide.start, at) < MIDDLE) return slide
    const isKnown = slide.mayKnow && time - slide.since <= KNOWN_MS
    return { ...slide, kind: isKnown ? 'known' : 'looking', far: at }
  }
  if (slide.kind === 'looking') return slide
  const out = heading(between(slide.start, slide.far))
  const on = heading(between(slide.far, at))
  return apart(out, on) <= STRAIGHT ? { ...slide, far: at } : slide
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

// Whether a known slide has turned, which is how it goes on into the choices of
// the choice it went to. One that goes straight back is giving up.
export function hasTurned(slide: Slide, at: Point): boolean {
  if (slide.kind !== 'known') return false
  const out = between(slide.start, slide.far)
  const on = between(slide.far, at)
  if (out.away < MIDDLE || on.away < TURN) return false
  return apart(heading(out), heading(on)) < BACK
}

// Whether a tap is on a circle that stays open, and not on the page round it.
export function isOnCircle(at: Point, middle: Point): boolean {
  return awayFrom(middle, at) <= RIM
}
