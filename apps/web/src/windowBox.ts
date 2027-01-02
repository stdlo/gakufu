// The boxes of a window that floats over the score: kept inside the room it
// has, clear of what opens there, and told which edge it is dragged to.
// Every number is a CSS pixel, from the room's top left corner.

import type { Side } from './desk.ts'
import { LEAST_HEIGHT, LEAST_WIDTH } from './screenSizes.ts'

export type Size = { width: number; height: number }
export type Box = Size & { left: number; top: number }

// Between the window and the edges of its room.
const GAP = 8
// How near to an edge the pointer docks the window there.
const DOCKS_WITHIN = 32
// How wide the score's sheet is at most, as in `score.css`, and with the least
// of the desk on both sides of it.
const PAGE = 1100
export const SHEET = PAGE + 2 * 32

const right = ({ left, width }: Box): number => left + width
const bottom = ({ top, height }: Box): number => top + height

function between(least: number, value: number, most: number): number {
  return Math.max(least, Math.min(value, most))
}

export function overlaps(a: Box, b: Box): boolean {
  return (
    a.left < right(b) &&
    b.left < right(a) &&
    a.top < bottom(b) &&
    b.top < bottom(a)
  )
}

// The box moved, and made smaller where it has to be, to be inside the room.
export function fitIn(room: Size, box: Box): Box {
  const width = Math.min(box.width, room.width - 2 * GAP)
  const height = Math.min(box.height, room.height - 2 * GAP)
  return {
    width,
    height,
    left: between(GAP, box.left, room.width - width - GAP),
    top: between(GAP, box.top, room.height - height - GAP),
  }
}

// Whether a box is where the room has all of it.
function isInside(room: Size, place: Box): boolean {
  const { left, top } = fitIn(room, place)
  return Math.abs(left - place.left) < 1 && Math.abs(top - place.top) < 1
}

// How far a box has gone from where it was.
function away(from: Box, to: Box): number {
  return Math.abs(to.left - from.left) + Math.abs(to.top - from.top)
}

// The box moved the least that has it clear of another. Where the room has no
// such place it is made narrower to fit beside that, or else lower to fit over
// it or under it, and it stays where it is when even that leaves too little.
export function clearOf(room: Size, box: Box, other: Box): Box {
  if (!overlaps(box, other)) return box
  const places = [
    { ...box, left: other.left - box.width - GAP },
    { ...box, left: right(other) + GAP },
    { ...box, top: other.top - box.height - GAP },
    { ...box, top: bottom(other) + GAP },
  ].filter((place) => isInside(room, place))
  const nearest = places.toSorted((a, b) => away(box, a) - away(box, b))[0]
  if (nearest) return nearest
  const before = other.left - 2 * GAP
  const after = room.width - right(other) - 2 * GAP
  const width = Math.max(before, after)
  if (width >= LEAST_WIDTH) {
    return { ...box, width, left: before > after ? GAP : right(other) + GAP }
  }
  const over = other.top - 2 * GAP
  const under = room.height - bottom(other) - 2 * GAP
  const height = Math.max(over, under)
  if (height < LEAST_HEIGHT) return box
  return { ...box, height, top: over > under ? GAP : bottom(other) + GAP }
}

// The box clear of several others at once: moved the least that has it so, at the
// size it is or else as narrow or as low as it is ever made. Nothing where no
// place is clear of them all.
export function clearOfAll(
  room: Size,
  box: Box,
  others: Box[],
  least: Size,
): Box | undefined {
  const isClear = (place: Box) =>
    !others.some((other) => overlaps(place, other))
  if (isClear(box)) return box
  const narrow = Math.min(box.width, least.width)
  const low = Math.min(box.height, least.height)
  const sizes: Size[] = [
    box,
    { width: narrow, height: box.height },
    { width: box.width, height: low },
    { width: narrow, height: low },
  ]
  for (const { width, height } of sizes) {
    const lefts = [
      box.left,
      GAP,
      room.width - width - GAP,
      ...others.flatMap((one) => [one.left - width - GAP, right(one) + GAP]),
    ]
    const tops = [
      box.top,
      GAP,
      room.height - height - GAP,
      ...others.flatMap((one) => [one.top - height - GAP, bottom(one) + GAP]),
    ]
    const places = lefts
      .flatMap((left) => tops.map((top) => ({ left, top, width, height })))
      .filter((place) => isInside(room, place) && isClear(place))
    const nearest = places.toSorted((a, b) => away(box, a) - away(box, b))[0]
    if (nearest) return nearest
  }
  return undefined
}

// The box clear of other windows and of what opens over the page, or where no
// place is clear of both, of the windows and of as much else as it can be.
export function clearPlace(
  room: Size,
  box: Box,
  windows: Box[],
  over: Box[],
  least: Size,
): Box {
  const ofBoth = clearOfAll(room, box, [...windows, ...over], least)
  if (ofBoth) return ofBoth
  const ofWindows = clearOfAll(room, box, windows, least) ?? box
  return over.reduce((now, other) => {
    const moved = clearOf(room, now, other)
    return windows.some((one) => overlaps(moved, one)) ? now : moved
  }, ofWindows)
}

// The edge a window is docked at when it is let go with the pointer here.
export function edgeAt(
  room: Size,
  { x, y }: { x: number; y: number },
): Side | undefined {
  if (x <= DOCKS_WITHIN) return 'left'
  if (x >= room.width - DOCKS_WITHIN) return 'right'
  if (y >= room.height - DOCKS_WITHIN) return 'bottom'
  return undefined
}

// How wide the desk is on either side of the sheet, which a phone's or a
// tablet's page leaves none of.
function deskBeside(room: Size, isFull: boolean): number {
  return isFull ? 0 : Math.max(0, (room.width - PAGE) / 2)
}

// Whether a window of a width covers no music on the desk beside the sheet.
export function hasDeskFor(room: Size, width: number): boolean {
  return deskBeside(room, false) >= width + 2 * GAP
}

// Where a window floats that nobody has moved: on the desk at the right, level
// with the first line, or else in the lower right corner, clear of it.
export function usualSpot(
  room: Size,
  width: number,
): { left: number; top: number } {
  return { left: room.width, top: hasDeskFor(room, width) ? 0 : room.height }
}

// How wide a window is that nobody has resized: as wide as is easy to read, or
// as the desk beside the sheet is, where that holds one no narrower than the
// least that shows a neck well.
export function usualWidth(room: Size, usual: number, least: number): number {
  const onDesk = deskBeside(room, false) - 2 * GAP
  return onDesk >= least ? Math.min(usual, onDesk) : usual
}

// Whether a window that floats lies over none of the sheet.
export function isOnDesk(
  room: Size,
  { left, width }: Pick<Box, 'left' | 'width'>,
  isFull: boolean,
): boolean {
  const desk = deskBeside(room, isFull)
  return left + width <= desk || left >= room.width - desk
}

export type Covered = { top: number; bottom: number }

// What two windows cover together.
export function bothCovered(one: Covered, other: Covered): Covered {
  return {
    top: Math.max(one.top, other.top),
    bottom: Math.max(one.bottom, other.bottom),
  }
}

// Whether what is worked on can be scrolled out from under a window: it is in
// a line of music, and all of that line fits over the window or under it.
export function leavesLine(room: Size, box: Box, line: number): boolean {
  return Math.max(box.top, room.height - bottom(box)) >= line
}

// How much of the page's height, from its top or up from its foot, is not to
// be scrolled to, since a window lies over the music there: all but the larger
// part that the window leaves over it or under it.
export function coveredBy(
  room: Size,
  box: Box,
  line: number,
  isFull: boolean,
): Covered {
  if (isOnDesk(room, box, isFull) || !leavesLine(room, box, line)) {
    return { top: 0, bottom: 0 }
  }
  return nearerEnd(room, box) === 'foot'
    ? { top: 0, bottom: Math.round(room.height - box.top) }
    : { top: Math.round(bottom(box)), bottom: 0 }
}

// Whether the room has a place at either side of a window for what is worked
// on, wherever along a line that is.
export function canStepAside(room: Size, { width }: Box): boolean {
  return 2 * (width + 2 * GAP) <= room.width
}

// The box at a side of its room, as high up as it was.
export function atSide(room: Size, box: Box, side: 'left' | 'right'): Box {
  return { ...box, left: side === 'left' ? GAP : room.width - box.width - GAP }
}

// The box at the top or the foot of its room, and low enough there for a line
// of music to fit under it or over it.
export function madeLower(
  room: Size,
  box: Box,
  line: number,
  end: 'top' | 'foot',
): Box {
  const most = Math.max(LEAST_HEIGHT, room.height - line - GAP)
  const height = Math.min(box.height, most)
  return {
    ...box,
    height,
    top: end === 'top' ? GAP : room.height - height - GAP,
  }
}

// The end of its room that a box is nearer to.
export function nearerEnd(room: Size, box: Box): 'top' | 'foot' {
  return box.top >= room.height - bottom(box) ? 'foot' : 'top'
}

// What a window is resized from: an edge, or the corner of two.
export type Edge = 'n' | 'e' | 's' | 'w' | 'ne' | 'se' | 'sw' | 'nw'

// The box with an edge or a corner of it drawn along, up to the edge of its
// room and down to the least it can be, and the others where they were.
export function resized(
  room: Size,
  from: Box,
  by: Edge,
  { x, y }: { x: number; y: number },
  least: Size,
): Box {
  const isFromLeft = by.includes('w')
  const isFromTop = by.includes('n')
  const wider = isFromLeft ? -x : x
  const higher = isFromTop ? -y : y
  const mostWide = isFromLeft ? right(from) - GAP : room.width - GAP - from.left
  const mostHigh = isFromTop ? bottom(from) - GAP : room.height - GAP - from.top
  const isWider = by.includes('e') || isFromLeft
  const isHigher = by.includes('s') || isFromTop
  const width = isWider
    ? between(least.width, from.width + wider, mostWide)
    : from.width
  const height = isHigher
    ? between(least.height, from.height + higher, mostHigh)
    : from.height
  return {
    width,
    height,
    left: isFromLeft ? right(from) - width : from.left,
    top: isFromTop ? bottom(from) - height : from.top,
  }
}

// The box moved by a step or, where it is at that edge of its room already, the
// edge itself, for it to dock there.
export function movedBy(
  room: Size,
  box: Box,
  { x, y }: { x: number; y: number },
): Box | Side {
  const moved = fitIn(room, { ...box, left: box.left + x, top: box.top + y })
  if (moved.left !== box.left || moved.top !== box.top) return moved
  if (x !== 0) return x < 0 ? 'left' : 'right'
  return y > 0 ? 'bottom' : moved
}
