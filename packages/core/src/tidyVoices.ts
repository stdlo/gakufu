// Tidies the voices of a score's measures as an import does those of a file:
// a measure whose two voices never sound at once has one, and of two the one
// with all its notes higher is the first.

import { produce } from 'immer'
import {
  measureMetaAt,
  staffMeasureAt,
  type Event,
  type MeasureRef,
  type Score,
  type TimeSignature,
  type Voice,
} from './model.ts'
import { midiNumber } from './pitch.ts'
import { repairVoice } from './repair.ts'
import { eventStarts, voiceTicks } from './ticks.ts'
import { gapRests } from './write.ts'

export type TidiedVoices = {
  score: Score
  // The measures with one voice now, and those whose two changed places.
  joined: MeasureRef[]
  changedRound: MeasureRef[]
}

// A measure is left as it is where tidying it would lose a mark on a rest, or
// part a slur, a hairpin, or a pedal from its other end.
export function tidyVoices(score: Score, measures: MeasureRef[]): TidiedVoices {
  const tidied: TidiedVoices = { score, joined: [], changedRound: [] }
  for (const ref of measures) {
    const [first, second] = staffMeasureAt(score, ref).voices
    if (!first?.events.length || !second?.events.length) continue
    const { time } = measureMetaAt(score, ref.measure)
    const one = oneVoice(first, second, time)
    const isLowerFirst = isAllHigher(second.events, first.events)
    if (!one && !isLowerFirst) continue
    const changed = produce(tidied.score, (draft) => {
      staffMeasureAt(draft, ref).voices = one ? [one] : [second, first]
    })
    const isWhole = [0, 1].every(
      (voice) =>
        repairVoice(changed, { ...ref, voice }, () => false) === changed,
    )
    if (!isWhole) continue
    tidied.score = changed
    if (one) tidied.joined.push(ref)
    else tidied.changedRound.push(ref)
  }
  return tidied
}

// Whether every note of some events is higher than every note of others.
export function isAllHigher(events: Event[], others: Event[]): boolean {
  const pitches = (some: Event[]) =>
    some.flatMap(({ notes }) => notes.map(midiNumber))
  const [own, lower] = [pitches(events), pitches(others)]
  if (own.length === 0 || lower.length === 0) return false
  return Math.min(...own) > Math.max(...lower)
}

type Timed = { event: Event; start: number; end: number }

function notesOf(voice: Voice): Timed[] {
  const starts = eventStarts(voice)
  return voice.events.flatMap((event, index) =>
    event.notes.length > 0
      ? [{ event, start: starts[index] ?? 0, end: starts[index + 1] ?? 0 }]
      : [],
  )
}

// The one voice that two make, or undefined where they sound at once or a
// rest that would go has a mark.
function oneVoice(
  first: Voice,
  second: Voice,
  time: TimeSignature,
): Voice | undefined {
  const [own, others] = [notesOf(first), notesOf(second)]
  if (others.length === 0) return hasMarkedRests(second) ? undefined : first
  if (own.length === 0) return hasMarkedRests(first) ? undefined : second
  const soundAtOnce = own.some((one) =>
    others.some((other) => one.start < other.end && other.start < one.end),
  )
  if (soundAtOnce || hasMarkedRests(first) || hasMarkedRests(second)) {
    return undefined
  }
  const events: Event[] = []
  let tick = 0
  const fillTo = (end: number) => {
    const tuplet = events.at(-1)?.duration.tuplet
    events.push(...gapRests(tick, end - tick, time, tuplet))
    tick = end
  }
  for (const note of [...own, ...others].toSorted(
    (a, b) => a.start - b.start,
  )) {
    fillTo(note.start)
    events.push(note.event)
    tick = note.end
  }
  fillTo(Math.max(voiceTicks(first), voiceTicks(second)))
  // A gap that no rests fill, as in a tuplet that two voices share, is left.
  return voiceTicks({ events }) === tick ? { events } : undefined
}

function hasMarkedRests({ events }: Voice): boolean {
  return events.some(
    ({ notes, duration: _, ...marks }) =>
      notes.length === 0 && Object.keys(marks).length > 0,
  )
}
