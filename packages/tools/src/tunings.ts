// The notes that are tuned to, and how far a pitch is from one.

import { centsBetween } from './cents.ts'

const A4 = 69

// What A may be tuned to, in hertz: old pitch at 415, and the high pitch of
// some organs and wind bands, with room to spare.
export const A_RANGE = { min: 400, max: 480 }

// The strings are MIDI notes, from the lowest.
export type Tuning = {
  name: string
  strings: readonly number[]
  // Whether its notes are named with flats, as in the keys it is played in.
  hasFlats?: true
}

export const TUNINGS = {
  standard: { name: 'Standard', strings: [40, 45, 50, 55, 59, 64] },
  dropD: { name: 'Drop D', strings: [38, 45, 50, 55, 59, 64] },
  halfStepDown: {
    name: 'Half a step down',
    strings: [39, 44, 49, 54, 58, 63],
    hasFlats: true,
  },
  openG: { name: 'Open G', strings: [38, 43, 50, 55, 59, 62] },
  openD: { name: 'Open D', strings: [38, 45, 50, 54, 57, 62] },
  dadgad: { name: 'DADGAD', strings: [38, 45, 50, 55, 57, 62] },
} satisfies Record<string, Tuning>

// A string that is taken for the one played stays so until another is nearer by
// this much, so that a string halfway between two names one of them.
const NEARER_CENTS = 30

export function hertzOf(note: number, a: number): number {
  return a * 2 ** ((note - A4) / 12)
}

// How far a pitch is from a note: above zero where it is too high.
export function centsFrom(note: number, hertz: number, a: number): number {
  return centsBetween(hertzOf(note, a), hertz)
}

// The note of the piano that is nearest to a pitch.
export function nearestNote(hertz: number, a: number): number {
  return A4 + Math.round(centsBetween(a, hertz) / 100)
}

// Which of the strings is played, by its place among them, given the one that
// was taken for it a moment ago.
export function stringPlayed(
  strings: readonly number[],
  hertz: number,
  a: number,
  before?: number,
): number {
  const distance = (string: number) =>
    Math.abs(centsFrom(strings[string] ?? Infinity, hertz, a))
  const nearest = strings.reduce(
    (best, _, string) => (distance(string) < distance(best) ? string : best),
    0,
  )
  if (before === undefined) return nearest
  return distance(nearest) < distance(before) - NEARER_CENTS ? nearest : before
}
