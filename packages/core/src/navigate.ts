// Finding events relative to one another in a voice.

import {
  eventAt,
  voiceAt,
  type EventRef,
  type Score,
  type VoiceRef,
} from './model.ts'
import { eventStarts } from './ticks.ts'
import type { Cursor } from './write.ts'

function eventsIn(score: Score, ref: VoiceRef): number {
  const measure =
    score.parts[ref.part]?.staves[ref.staff]?.measures[ref.measure]
  return measure?.voices[ref.voice]?.events.length ?? 0
}

// The event after this one in its voice, in a later measure if need be.
export function nextEvent(score: Score, ref: EventRef): EventRef | undefined {
  if (ref.event + 1 < eventsIn(score, ref)) {
    return { ...ref, event: ref.event + 1 }
  }
  for (let m = ref.measure + 1; m < score.measures.length; m += 1) {
    if (eventsIn(score, { ...ref, measure: m }) > 0) {
      return { ...ref, measure: m, event: 0 }
    }
  }
  return undefined
}

// The event before this one in its voice, in an earlier measure if need
// be.
export function previousEvent(
  score: Score,
  ref: EventRef,
): EventRef | undefined {
  if (ref.event > 0) return { ...ref, event: ref.event - 1 }
  for (let m = ref.measure - 1; m >= 0; m -= 1) {
    const count = eventsIn(score, { ...ref, measure: m })
    if (count > 0) return { ...ref, measure: m, event: count - 1 }
  }
  return undefined
}

// The cursor at the start of an event.
export function cursorAt(score: Score, ref: EventRef): Cursor {
  const tick = eventStarts(voiceAt(score, ref))[ref.event] ?? 0
  return {
    part: ref.part,
    staff: ref.staff,
    measure: ref.measure,
    voice: ref.voice,
    tick,
  }
}

// The event that starts at a cursor, if one does.
export function eventAtCursor(
  score: Score,
  cursor: Cursor,
): EventRef | undefined {
  if (eventsIn(score, cursor) === 0) return undefined
  const starts = eventStarts(voiceAt(score, cursor))
  const index = starts.slice(0, -1).indexOf(cursor.tick)
  if (index === -1) return undefined
  return {
    part: cursor.part,
    staff: cursor.staff,
    measure: cursor.measure,
    voice: cursor.voice,
    event: index,
  }
}

function isBefore(a: EventRef, b: EventRef): boolean {
  return a.measure < b.measure || (a.measure === b.measure && a.event < b.event)
}

// Every event from one to another in the same voice, in order, whichever
// of the two comes first.
export function eventsBetween(
  score: Score,
  a: EventRef,
  b: EventRef,
): EventRef[] {
  const [from, to] = isBefore(b, a) ? [b, a] : [a, b]
  const refs: EventRef[] = []
  let ref: EventRef | undefined = { ...from }
  while (ref && !isBefore(to, ref)) {
    eventAt(score, ref)
    refs.push(ref)
    ref = nextEvent(score, ref)
  }
  return refs
}

// An event and the events after it that it is tied into: one note that a
// barline cut into pieces, which is edited as one.
export function tiedChain(score: Score, ref: EventRef): EventRef[] {
  const chain = [ref]
  let last = ref
  while (eventAt(score, last).notes.some((note) => note.tieToNext)) {
    const next = nextEvent(score, last)
    if (!next) break
    chain.push(next)
    last = next
  }
  return chain
}
