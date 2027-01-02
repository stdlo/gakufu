import type { CSSProperties } from 'react'
import type { Opened } from './circles.ts'
import { RIM } from './ring.ts'

// The least room over a circle for what is said there, in CSS pixels: a line and
// a button of it, clear of what covers the top of the screen.
const LEAST_ROOM = 130
// How far over the circle it is said.
const OVER = 8

// Where what is said over the foot of the page goes while a circle is open at
// its usual place: over the circle, or where that has no room over it, and so
// stands far up the screen, to the foot as ever.
export function saidOver(held: Opened | undefined) {
  const top = held?.stands && held.stands.y - RIM
  if (top === undefined || top < LEAST_ROOM) return {}
  const style: CSSProperties & Record<'--over-circle', string> = {
    '--over-circle': `${innerHeight - top + OVER}px`,
  }
  return { 'data-over-circle': '', style }
}
