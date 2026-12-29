// How an arpeggio, a tremolo, and a glissando are played: the counting
// each takes from its note, with no score in sight.

import type { Duration, DurationBase, TremoloStrokes } from './model.ts'
import { durationTicks, TICKS_PER_QUARTER } from './ticks.ts'

// The notes of a spread chord follow one another a fifteenth of a second
// apart, which is how MuseScore plays them, and closer where that would
// take more than half of the chord's length.
const ARPEGGIO_STEP = 1 / 15

// How long after the first note of a spread chord the note at a place in
// the order they are struck comes, in seconds, for a chord of so many notes
// that lasts so long.
export function arpeggioDelay(
  place: number,
  count: number,
  seconds: number,
): number {
  if (count < 2) return 0
  return place * Math.min(ARPEGGIO_STEP, seconds / 2 / (count - 1))
}

const BEAMS: Record<DurationBase, number> = {
  whole: 0,
  half: 0,
  quarter: 0,
  eighth: 1,
  '16th': 2,
  '32nd': 3,
  '64th': 4,
}

// How many times a note with a tremolo's strokes on its stem is struck in
// its written length. A stroke is one more beam: one makes eighths of a
// quarter note and sixteenths of an eighth, and three make thirty-seconds
// of a quarter.
export function tremoloCount(
  { base, dots }: Duration,
  strokes: TremoloStrokes,
): number {
  const unit = TICKS_PER_QUARTER / 2 ** (BEAMS[base] + strokes)
  return Math.max(1, Math.round(durationTicks({ base, dots }) / unit))
}

// How many notes the two notes of a tremolo between them make together,
// each of that length: the strokes are the beams the notes would have, so
// one makes eighths and three make thirty-seconds.
export function alternatingCount(
  each: Duration,
  strokes: TremoloStrokes,
): number {
  const unit = TICKS_PER_QUARTER / 2 ** strokes
  return Math.max(2, Math.round((2 * durationTicks(each)) / unit))
}

// The share of its length a note is held before a glissando leaves it, as
// MuseScore plays one.
export const HELD_BEFORE_GLISSANDO = 2 / 3

// The half steps a glissando goes through between its two notes.
export function halfStepsBetween(from: number, to: number): number[] {
  const way = Math.sign(to - from)
  const count = Math.max(0, Math.abs(to - from) - 1)
  return Array.from({ length: count }, (_, index) => from + way * (index + 1))
}
