// When the small notes before a note are played. Those with a stroke
// through the stem, an acciaccatura, are played quickly before the beat, so
// the note keeps its place. Those without are played on the beat in time
// taken from the note: one alone, an appoggiatura, takes half of the note,
// or two thirds of a dotted one, and several are played quickly.

import type { Duration, GraceNotes } from './model.ts'
import { durationTicks, TICKS_PER_QUARTER } from './ticks.ts'

// A small note played quickly lasts a 32nd, and all of them before one note
// together no longer than an eighth, or half of the note they take time
// from.
const QUICK = TICKS_PER_QUARTER / 8
const LONGEST_BEFORE_BEAT = TICKS_PER_QUARTER / 2

// Where each small note starts, and where the note they stand before then
// does, in ticks from the place the note is written at.
export function graceOffsets(
  grace: GraceNotes,
  duration: Duration,
): { starts: number[]; note: number } {
  const count = grace.pitches.length
  if (grace.slashed) {
    const each = Math.min(QUICK, LONGEST_BEFORE_BEAT / count)
    return {
      starts: grace.pitches.map((_, index) => (index - count) * each),
      note: 0,
    }
  }
  const length = durationTicks(duration)
  const taken = duration.dots === 1 ? (length * 2) / 3 : length / 2
  const each = count === 1 ? taken : Math.min(QUICK, taken / count)
  return {
    starts: grace.pitches.map((_, index) => index * each),
    note: count * each,
  }
}
