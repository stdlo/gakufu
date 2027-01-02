// Where a circle stands that is opened at its usual place, which gives way to
// what it is for, so that the page never has to.

import { awayFrom, RIM, type Point, type Screen } from './ring.ts'

export type Box = { left: number; top: number; right: number; bottom: number }

// How far round what was tapped the notes beside it are, in CSS pixels: the next
// one on either side, and as high and as low as the staff goes.
const BESIDE = { x: 96, y: 32 }
// The least that is left between what was tapped and the circle.
const LEAST = { x: 8, y: 8 }

function grown(box: Box, by: Point): Box {
  return {
    left: box.left - by.x,
    top: box.top - by.y,
    right: box.right + by.x,
    bottom: box.bottom + by.y,
  }
}

function liesOn(middle: Point, box: Box): boolean {
  const nearest = {
    x: Math.min(box.right, Math.max(box.left, middle.x)),
    y: Math.min(box.bottom, Math.max(box.top, middle.y)),
  }
  return awayFrom(middle, nearest) < RIM
}

function isWhole({ x, y }: Point, screen: Screen): boolean {
  return (
    x - RIM >= screen.left &&
    x + RIM <= screen.right &&
    y - RIM >= screen.top &&
    y + RIM <= screen.bottom
  )
}

// The middle of the circle: its usual place, or where that would hide what was
// tapped or the notes beside it, straight up from there until it stands over
// them. On a screen too low for that it goes across the screen instead, until it
// stands beside them. Where no place leaves the notes beside it in sight it
// keeps clear of what was tapped alone, and on a screen too small for that too it
// stays at its usual place.
export function standClear(
  usual: Point,
  tapped: Box | undefined,
  screen: Screen,
): Point {
  if (!tapped) return usual
  const isAtRight = usual.x > (screen.left + screen.right) / 2
  for (const room of [BESIDE, LEAST]) {
    const kept = grown(tapped, room)
    if (!liesOn(usual, kept)) return usual
    const over = { x: usual.x, y: kept.top - RIM }
    const beside = {
      x: isAtRight ? kept.left - RIM : kept.right + RIM,
      y: usual.y,
    }
    const clear = [over, beside].find((place) => isWhole(place, screen))
    if (clear) return clear
  }
  return usual
}
