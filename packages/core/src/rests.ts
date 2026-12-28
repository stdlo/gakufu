// Taking rests out of what is written: a rest deleted, and notes held
// through the rests after them or cut back to leave one. Each returns a
// new score and says what it could not do, so that whoever asked can be
// told in words.

import { produce } from 'immer'
import { settled, type MarksRemoved } from './marksRemoved.ts'
import {
  measureMetaAt,
  staffMeasureAt,
  type Duration,
  type Event,
  type EventRef,
  type NoteValue,
  type Score,
  type TimeSignature,
} from './model.ts'
import {
  DURATION_BASES,
  durationTicks,
  eventStarts,
  splitSpan,
} from './ticks.ts'
import { barTicks, restsFor, tiedPieces } from './write.ts'

// The selected events of each voice of each measure, last first, so that
// one made into several moves none still to come.
function byVoice(refs: EventRef[]): { ref: EventRef; events: number[] }[] {
  const groups = Map.groupBy(
    refs,
    ({ part, staff, measure, voice }) => `${part}:${staff}:${measure}:${voice}`,
  )
  return [...groups.values()].flatMap((group) => {
    const [ref] = group
    const events = group.map(({ event }) => event).toSorted((a, b) => b - a)
    return ref ? [{ ref, events }] : []
  })
}

function isRest(event: Event | undefined): boolean {
  return event !== undefined && event.notes.length === 0
}

function hasNotes(events: Event[]): boolean {
  return events.some((event) => event.notes.length > 0)
}

// The one note value that lasts a number of ticks, plain or dotted.
function singleValue(ticks: number): NoteValue | undefined {
  for (const base of DURATION_BASES) {
    for (const dots of [1, 0] as const) {
      if (durationTicks({ base, dots }) === ticks) return { base, dots }
    }
  }
  return undefined
}

// How a note that lasts so long is written from a tick of its measure, as
// print has it: one value where one lasts as long, plain or dotted, and
// otherwise values tied together, each on a multiple of its own length.
function heldValues(start: number, length: number): Duration[] | undefined {
  const single = singleValue(length)
  if (single) return [single]
  const split = splitSpan(start, length)
  return split.remainder === 0 ? split.durations : undefined
}

// Makes the note at `from` last through the rests after it, up to the one
// at `to`. A hairpin or a pedal that ended with one of the rests ends with
// the note, which is at the same moment or later. Whatever else stood on
// the rests goes with them. Returns whether it could: a note or a rest of
// a tuplet keeps its length.
function holdThrough(events: Event[], from: number, to: number): boolean {
  const note = events[from]
  const taken = events.slice(from, to + 1)
  if (!note || taken.some((event) => event.duration.tuplet)) return false
  const start = eventStarts({ events })[from] ?? 0
  let length = 0
  for (const event of taken) length += durationTicks(event.duration)
  const values = heldValues(start, length)
  if (!values) return false
  const held: Event = { ...note }
  for (const rest of taken.slice(1)) {
    if (rest.hairpinEnd) held.hairpinEnd = true
    if (rest.pedalEnd) held.pedalEnd = true
  }
  events.splice(from, taken.length, ...tiedPieces(held, values, true, true))
  return true
}

// A voice's events as the first voice of a measure has them: every rest
// printed, and rests to the barline after the last of them.
function asFirstVoice(
  events: Event[],
  bar: number,
  time: TimeSignature,
): Event[] {
  const shown = events.map((event) => {
    const printed = { ...event }
    delete printed.hidden
    return printed
  })
  const end = eventStarts({ events }).at(-1) ?? 0
  return [...shown, ...restsFor(end, Math.max(0, bar - end), time)]
}

// Why a rest that was to be deleted is still there.
export type RestKept = {
  ref: EventRef
  why: 'starts its measure' | 'alone in its measure' | 'in a tuplet'
}

export type RestsDeleted = {
  score: Score
  kept: RestKept[]
  removed: MarksRemoved
}

// Deletes rests, as print allows each to go. One of the first voice is
// taken into the note before it in its measure, which lasts through it
// and through any rest between them; one with no note before it there
// stays, since the first voice's rests show where the beats are. One of a
// voice after the first is no longer printed, and the voice ends with its
// last note or printed rest. A voice left with nothing but rests is gone:
// when that is the first, the other voice's notes are the staff's first
// voice from then on.
export function deleteRests(score: Score, refs: EventRef[]): RestsDeleted {
  const kept: RestKept[] = []
  const rests = refs.filter((ref) =>
    isRest(staffMeasureAt(score, ref).voices[ref.voice]?.events[ref.event]),
  )
  const edited = produce(score, (draft) => {
    for (const { ref, events: picked } of byVoice(rests)) {
      const measure = staffMeasureAt(draft, ref)
      const voice = measure.voices[ref.voice]
      if (!voice) continue
      const { events } = voice
      const keep = (event: number, why: RestKept['why']) => {
        kept.push({ ref: { ...ref, event }, why })
      }
      if (ref.voice > 0) {
        for (const index of picked) {
          const rest = events[index]
          if (!rest) continue
          rest.hidden = true
          delete rest.fermata
          delete rest.fermataSide
        }
        while (events.at(-1)?.hidden) events.pop()
        if (!hasNotes(events)) voice.events = []
        continue
      }
      if (!hasNotes(events)) {
        const other = measure.voices.find((one) => hasNotes(one.events))
        if (!other) {
          for (const index of picked) keep(index, 'alone in its measure')
          continue
        }
        const { time } = measureMetaAt(draft, ref.measure)
        measure.voices = [
          { events: asFirstVoice(other.events, barTicks(draft, ref), time) },
        ]
        continue
      }
      for (const index of picked) {
        // One between a note and a rest already taken went with that one.
        if (!isRest(events[index])) continue
        const from = events.findLastIndex(
          (event, at) => at < index && event.notes.length > 0,
        )
        if (from === -1) keep(index, 'starts its measure')
        else if (!holdThrough(events, from, index)) keep(index, 'in a tuplet')
      }
    }
  })
  return { ...settled(score, edited, rests), kept }
}

export type NotesHeld = { score: Score; held: number; removed: MarksRemoved }

// Makes each of these notes last through the rests that follow it in its
// measure, up to the next note of its voice or the barline. Rests among
// the events are passed over, and so is a note with no rest after it or
// one of a tuplet.
export function holdNotes(score: Score, refs: EventRef[]): NotesHeld {
  let held = 0
  const edited = produce(score, (draft) => {
    for (const { ref, events: picked } of byVoice(refs)) {
      const events = staffMeasureAt(draft, ref).voices[ref.voice]?.events
      if (!events) continue
      for (const index of picked) {
        if (isRest(events[index])) continue
        let last = index
        while (isRest(events[last + 1])) last += 1
        if (last > index && holdThrough(events, index, last)) held += 1
      }
    }
  })
  return { ...settled(score, edited, refs), held }
}

// Cuts each of these notes back to half its length, with a rest for the
// other half, which is what holding it through that rest undoes. Only a
// note whose half is plain to write is cut: one with no dot, in no tuplet,
// and tied to nothing after it. Returns how many were cut.
export function halveNotes(
  score: Score,
  refs: EventRef[],
): { score: Score; halved: number } {
  let halved = 0
  const edited = produce(score, (draft) => {
    for (const { ref, events: picked } of byVoice(refs)) {
      const events = staffMeasureAt(draft, ref).voices[ref.voice]?.events
      if (!events) continue
      const { time } = measureMetaAt(draft, ref.measure)
      for (const index of picked) {
        const event = events[index]
        if (!event || isRest(event)) continue
        const { base, dots, tuplet } = event.duration
        const half = DURATION_BASES[DURATION_BASES.indexOf(base) + 1]
        const isTied = event.notes.some((note) => note.tieToNext)
        if (!half || dots > 0 || tuplet || isTied) continue
        const length = durationTicks({ base: half, dots: 0 })
        const start = eventStarts({ events })[index] ?? 0
        event.duration = { base: half, dots: 0 }
        events.splice(index + 1, 0, ...restsFor(start + length, length, time))
        halved += 1
      }
    }
  })
  return { score: edited, halved }
}
