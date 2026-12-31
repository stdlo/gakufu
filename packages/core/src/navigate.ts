// Finding events relative to one another in a voice.

import {
  eventAt,
  staffMeasureAt,
  voiceAt,
  type Event,
  type EventRef,
  type Score,
  type VoiceRef,
} from './model.ts'
import { midiNumber } from './pitch.ts'
import type { VoiceEvent } from './sungPlaces.ts'
import { eventStarts, voiceTicks } from './ticks.ts'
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

// The event that starts where this one ends in its voice, over a barline
// too. There is none after a voice that stops before its barline.
export function touchingEvent(
  score: Score,
  ref: EventRef,
): EventRef | undefined {
  const next = nextEvent(score, ref)
  if (!next || next.measure === ref.measure) return next
  const { voices } = staffMeasureAt(score, ref)
  const [bar = 0, end = bar] = [voices[0], voices[ref.voice]].map((voice) =>
    voice ? voiceTicks(voice) : 0,
  )
  return next.measure === ref.measure + 1 && end >= bar ? next : undefined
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

export function isBefore(a: VoiceEvent, b: VoiceEvent): boolean {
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

export function samePitches(a: Event, b: Event): boolean {
  const pitches = (event: Event) =>
    event.notes.map(midiNumber).toSorted((x, y) => x - y)
  return pitches(a).join() === pitches(b).join()
}

function isWholeTie(from: Event, to: Event): boolean {
  if (from.slash) return from.slashTied === true && to.slash !== undefined
  return (
    from.notes.length > 0 &&
    from.notes.every((note) => note.tieToNext) &&
    samePitches(from, to)
  )
}

// The pieces of one note that barlines cut: an event with the events
// before and after it that hold exactly its pitches, every one tied to
// the next. They are edited as one. A chord tied to a different chord is
// not a piece of it.
export function tiedChain(score: Score, ref: EventRef): EventRef[] {
  const chain = [ref]
  for (;;) {
    const first = chain[0] ?? ref
    const before = previousEvent(score, first)
    if (!before) break
    if (!isWholeTie(eventAt(score, before), eventAt(score, first))) break
    chain.unshift(before)
  }
  for (;;) {
    const last = chain.at(-1) ?? ref
    const after = nextEvent(score, last)
    if (!after) break
    if (!isWholeTie(eventAt(score, last), eventAt(score, after))) break
    chain.push(after)
  }
  return chain
}
