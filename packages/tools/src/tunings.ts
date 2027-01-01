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
  halfStepDown: {
    name: 'Half a step down',
    strings: [39, 44, 49, 54, 58, 63],
    hasFlats: true,
  },
  wholeStepDown: {
    name: 'A whole step down',
    strings: [38, 43, 48, 53, 57, 62],
  },
  dropD: { name: 'Drop D', strings: [38, 45, 50, 55, 59, 64] },
  doubleDropD: { name: 'Double drop D', strings: [38, 45, 50, 55, 59, 62] },
  dropCSharp: { name: 'Drop C♯', strings: [37, 44, 49, 54, 58, 63] },
  dropC: { name: 'Drop C', strings: [36, 43, 48, 53, 57, 62] },
  dropB: { name: 'Drop B', strings: [35, 42, 47, 52, 56, 61] },
  openD: { name: 'Open D', strings: [38, 45, 50, 54, 57, 62] },
  openE: { name: 'Open E', strings: [40, 47, 52, 56, 59, 64] },
  openG: { name: 'Open G', strings: [38, 43, 50, 55, 59, 62] },
  openA: { name: 'Open A', strings: [40, 45, 52, 57, 61, 64] },
  openC: { name: 'Open C', strings: [36, 43, 48, 55, 60, 64] },
  dadgad: { name: 'DADGAD', strings: [38, 45, 50, 55, 57, 62] },
} satisfies Record<string, Tuning>

export type TuningName = keyof typeof TUNINGS

// The tunings as a player looks for one: every string lowered alike, the
// lowest string dropped, and the open strings a chord or nearly one.
export const TUNING_GROUPS: readonly {
  name: string
  tunings: readonly TuningName[]
}[] = [
  {
    name: 'Standard',
    tunings: ['standard', 'halfStepDown', 'wholeStepDown'],
  },
  {
    name: 'Drop',
    tunings: ['dropD', 'doubleDropD', 'dropCSharp', 'dropC', 'dropB'],
  },
  {
    name: 'Open',
    tunings: ['openD', 'openE', 'openG', 'openA', 'openC', 'dadgad'],
  },
]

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
