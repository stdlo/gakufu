// How far a pianist's fingers are from one another, in semitones, counted up
// the keys for the right hand and down them for the left.

import type { Finger } from '@gakufu/core'

// 1 for the thumb to 5 for the little finger.
export type PianoFinger = Exclude<Finger, 0>

// What two fingers span, the one nearer the thumb first: at least and at
// most, then in comfort, then at rest. Where the least is under 0, one passes
// under or over the other.
type Span = {
  least: number
  most: number
  comfort: [number, number]
  rest: [number, number]
}

function span(
  least: number,
  most: number,
  comfort: [number, number],
  rest: [number, number],
): Span {
  return { least, most, comfort, rest }
}

// Table 1 of Parncutt, Sloboda, Clarke, Raekallio, and Desain, "An Ergonomic
// Model of Keyboard Fingering for Melodic Fragments", Music Perception 14
// (1997), by the finger nearer the thumb and then the other.
const SPANS: Record<string, Span> = {
  '1-2': span(-5, 10, [-3, 8], [1, 5]),
  '1-3': span(-4, 12, [-2, 10], [3, 7]),
  '1-4': span(-3, 14, [-1, 12], [5, 9]),
  '1-5': span(-1, 15, [1, 13], [7, 10]),
  '2-3': span(1, 5, [1, 3], [1, 2]),
  '2-4': span(1, 7, [1, 5], [3, 4]),
  '2-5': span(2, 10, [2, 8], [5, 6]),
  '3-4': span(1, 4, [1, 2], [1, 2]),
  '3-5': span(1, 7, [1, 5], [3, 4]),
  '4-5': span(1, 5, [1, 3], [1, 2]),
}

// The most that any two fingers of a hand span.
export const WIDEST_REACH = 15

function outside(distance: number, [from, to]: [number, number]): number {
  return Math.max(0, from - distance, distance - to)
}

function spanOf(near: PianoFinger, far: PianoFinger): Span {
  const found = SPANS[`${near}-${far}`]
  if (!found) throw new RangeError(`No span from finger ${near} to ${far}`)
  return found
}

// How hard it is to have two different fingers so far apart, from 0 at rest,
// and Infinity past what they reach. The thumb moves more freely than the
// other fingers, so a semitone costs it half as much.
export function strainOf(
  finger: PianoFinger,
  other: PianoFinger,
  distance: number,
): number {
  if (finger > other) return strainOf(other, finger, -distance)
  const { least, most, comfort, rest } = spanOf(finger, other)
  if (distance < least || distance > most) return Infinity
  const perSemitone = finger === 1 ? 1 : 2
  return perSemitone * outside(distance, rest) + 2 * outside(distance, comfort)
}

// How far the hand has to move for one finger to be so far from where another
// was, or from where it was itself: 0 while both are in comfort.
export function shiftFor(
  finger: PianoFinger,
  other: PianoFinger,
  distance: number,
): number {
  if (finger === other) return Math.abs(distance)
  if (finger > other) return shiftFor(other, finger, -distance)
  return outside(distance, spanOf(finger, other).comfort)
}
