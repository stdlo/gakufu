// The boxes of a window that floats over the score: kept inside the room it
// has, clear of what opens there, and told which edge it is dragged to.
// Every number is a CSS pixel, from the room's top left corner.

import type { Side } from './desk.ts'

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
// The least height of music that is worth scrolling to, a staff with what is
// over it and under it.
const LEAST_MUSIC = 120
// The smallest a window is made by hand.
export const LEAST_WIDTH = 300
const LEAST_HEIGHT = 140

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

// The box moved the least that has it clear of another. Where the room has no
// such place it is made lower to fit over that or under it, and it stays where
// it is when even that leaves too little.
export function clearOf(room: Size, box: Box, other: Box): Box {
  if (!overlaps(box, other)) return box
  const places = [
    { ...box, left: other.left - box.width - GAP },
    { ...box, left: right(other) + GAP },
    { ...box, top: other.top - box.height - GAP },
    { ...box, top: bottom(other) + GAP },
  ].filter((place) => {
    const { left, top } = fitIn(room, place)
    return Math.abs(left - place.left) < 1 && Math.abs(top - place.top) < 1
  })
  const movedBy = ({ left, top }: Box) =>
    Math.abs(left - box.left) + Math.abs(top - box.top)
  const nearest = places.toSorted((a, b) => movedBy(a) - movedBy(b))[0]
  if (nearest) return nearest
  const over = other.top - 2 * GAP
  const under = room.height - bottom(other) - 2 * GAP
  const height = Math.max(over, under)
  if (height < LEAST_HEIGHT) return box
  return { ...box, height, top: over > under ? GAP : bottom(other) + GAP }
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

// How much of the page's height, from its top or up from its foot, is not to
// be scrolled to, since a window lies over the music there: all but the larger
// part that the window leaves over it or under it.
export function coveredBy(room: Size, box: Box, isFull: boolean): Covered {
  const under = room.height - bottom(box)
  if (isOnDesk(room, box, isFull) || Math.max(box.top, under) < LEAST_MUSIC) {
    return { top: 0, bottom: 0 }
  }
  return box.top >= under
    ? { top: 0, bottom: Math.round(room.height - box.top) }
    : { top: Math.round(bottom(box)), bottom: 0 }
}

// What a window is resized from: an edge, or the corner of two.
export type Edge = 'n' | 'e' | 's' | 'w' | 'ne' | 'se' | 'sw' | 'nw'

// The box with an edge or a corner of it drawn along, and the others where they
// were. It gets no higher than all that is in it needs, which is `whole`.
export function resized(
  room: Size,
  from: Box,
  by: Edge,
  { x, y }: { x: number; y: number },
  whole: number,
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
    ? between(LEAST_WIDTH, from.width + wider, mostWide)
    : from.width
  const height = isHigher
    ? between(LEAST_HEIGHT, from.height + higher, Math.min(whole, mostHigh))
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
