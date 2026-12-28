// What to schedule and when, worked out from plain numbers. A position is
// seconds into the performance at its written tempo, and a time is seconds
// on the audio clock.

import type { Performance, PerformedNote } from '@gakufu/core'

// The notes that start from one position up to, but not at, another.
export function notesStarting(
  performance: Performance,
  from: number,
  to: number,
): PerformedNote[] {
  return performance.notes.filter((n) => n.start >= from && n.start < to)
}

// Where a note stops sounding: where its key is let go, or where the pedal
// that holds it lifts.
export function soundingEnd(note: PerformedNote): number {
  return note.start + (note.sounds ?? note.length)
}

// A note this close to its end is over: rounding leaves some notes ending
// a hair after the next one starts.
const SHORTEST_REMAINDER = 0.01

// The notes already under way at a position, which playing from there
// picks up for the rest of their length.
export function notesUnderWay(
  performance: Performance,
  position: number,
): PerformedNote[] {
  return performance.notes.filter(
    (n) => n.start < position && soundingEnd(n) > position + SHORTEST_REMAINDER,
  )
}

// A moment when the position and the audio clock are both known, and how
// fast the position moves from then on.
export type Anchor = { position: number; time: number; tempoScale: number }

// Before the anchor's time playback hasn't begun, so the position waits.
export function positionAt(anchor: Anchor, time: number): number {
  const elapsed = Math.max(0, time - anchor.time)
  return anchor.position + elapsed * anchor.tempoScale
}

export function timeAt(anchor: Anchor, position: number): number {
  return anchor.time + (position - anchor.position) / anchor.tempoScale
}
