// What is written from one event to the next of its voice: the strokes of
// a tremolo between two notes, and a glissando's line.

import {
  eventAt,
  type DurationBase,
  type Event,
  type EventRef,
  type Score,
} from './model.ts'
import { touchingEvent } from './navigate.ts'

// The lengths the two notes of a tremolo between them may have, each with
// the length of both, which either note is written with. Print has no
// tremolo between two notes longer than wholes or shorter than quarters.
export const LENGTH_OF_BOTH: Partial<Record<DurationBase, DurationBase>> = {
  half: 'whole',
  quarter: 'half',
  eighth: 'quarter',
}

function isPlain(event: Event): boolean {
  const { base, dots, tuplet } = event.duration
  return LENGTH_OF_BOTH[base] !== undefined && dots === 0 && !tuplet
}

// Whether two events that follow one another in a measure can have a
// tremolo between them: both are notes, of one plain length.
export function isTremoloPair(
  first: Event,
  second: Event | undefined,
): boolean {
  return (
    second !== undefined &&
    first.notes.length > 0 &&
    second.notes.length > 0 &&
    isPlain(first) &&
    isPlain(second) &&
    first.duration.base === second.duration.base
  )
}

export type TremoloEnd = 'start' | 'stop' | undefined

// For each event of a voice in one measure, whether a tremolo between two
// notes starts on it or ends on it. A note a tremolo ends on starts none.
export function tremoloEnds(events: Event[]): TremoloEnd[] {
  const ends: TremoloEnd[] = events.map(() => undefined)
  events.forEach((event, index) => {
    if (
      event.tremoloToNext !== undefined &&
      ends[index] === undefined &&
      isTremoloPair(event, events[index + 1])
    ) {
      ends[index] = 'start'
      ends[index + 1] = 'stop'
    }
  })
  return ends
}

// The event a glissando from this one leads to: the one that follows it in
// its voice, when that is a note.
export function glissandoEnd(
  score: Score,
  ref: EventRef,
): EventRef | undefined {
  const next = touchingEvent(score, ref)
  return next && eventAt(score, next).notes.length > 0 ? next : undefined
}
