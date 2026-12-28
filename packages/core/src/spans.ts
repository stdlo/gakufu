// Hairpins and the sustain pedal, put over notes and removed. Each runs from
// the start of one event of a voice to the end of another.

import { produce, type Draft } from 'immer'
import {
  eventAt,
  partAt,
  type Event,
  type EventRef,
  type Hairpin,
  type Score,
} from './model.ts'
import { eventsBetween, nextEvent, previousEvent } from './navigate.ts'

// A mark that runs from the start of one event to the end of another in
// its voice: how its start is read and written, and the field of its end.
type Run<Kind> = {
  end: 'hairpinEnd' | 'pedalEnd'
  read: (event: Event) => Kind | undefined
  write: (event: Draft<Event>, kind: Kind | undefined) => void
}

const HAIRPIN: Run<Hairpin> = {
  end: 'hairpinEnd',
  read: (event) => event.hairpinStart,
  write: (event, hairpin) => {
    if (hairpin) event.hairpinStart = hairpin
    else delete event.hairpinStart
  },
}

const PEDAL: Run<true> = {
  end: 'pedalEnd',
  read: (event) => event.pedalStart || undefined,
  write: (event, down) => {
    if (down) event.pedalStart = true
    else delete event.pedalStart
  },
}

// The run that is still going once an event has gone by, if one is.
function runPast<Kind>(
  score: Score,
  ref: EventRef | undefined,
  run: Run<Kind>,
): Kind | undefined {
  for (let at = ref; at; at = previousEvent(score, at)) {
    const event = eventAt(score, at)
    if (event[run.end]) return undefined
    const kind = run.read(event)
    if (kind !== undefined) return kind
  }
  return undefined
}

// Puts a run over the events from one to another of a voice, or takes off
// the one of its kind that lies over exactly those. Two of a kind never
// lie over one event, so a run already there gives way: it ends before the
// new one, and what is left of it after the new one starts again there.
function toggleRun<Kind>(
  score: Score,
  from: EventRef,
  to: EventRef,
  run: Run<Kind>,
  kind: Kind,
): Score {
  const over = eventsBetween(score, from, to)
  const [first] = over
  const last = over.at(-1)
  if (!first || !last) return score
  const isThere = over.every((ref, index) => {
    const event = eventAt(score, ref)
    const starts = index === 0 ? kind : undefined
    const ends = index === over.length - 1
    return run.read(event) === starts && Boolean(event[run.end]) === ends
  })
  const before = previousEvent(score, first)
  const after = nextEvent(score, last)
  const cutShort = runPast(score, before, run)
  const goesOn = runPast(score, last, run)
  return produce(score, (draft) => {
    for (const ref of over) {
      const event = eventAt(draft, ref)
      run.write(event, undefined)
      delete event[run.end]
    }
    if (isThere) return
    if (before && cutShort !== undefined) eventAt(draft, before)[run.end] = true
    if (after && goesOn !== undefined) run.write(eventAt(draft, after), goesOn)
    run.write(eventAt(draft, first), kind)
    eventAt(draft, last)[run.end] = true
  })
}

// Draws a crescendo or a diminuendo hairpin under the events from one to
// another of a voice, or removes the hairpin of that kind that lies under
// exactly those.
export function toggleHairpin(
  score: Score,
  from: EventRef,
  to: EventRef,
  hairpin: Hairpin,
): Score {
  return toggleRun(score, from, to, HAIRPIN, hairpin)
}

// Puts the sustain pedal down at one event of a piano's voice and lifts it
// after another, or removes the pedal that is held over exactly those. One
// that starts on the event after another ends is a lift and retake, and so
// is one put where a pedal is already down.
export function togglePedal(score: Score, from: EventRef, to: EventRef): Score {
  const { instrument } = partAt(score, from.part)
  if (instrument !== 'piano') {
    throw new RangeError(`A ${instrument} has no sustain pedal`)
  }
  return toggleRun(score, from, to, PEDAL, true)
}
