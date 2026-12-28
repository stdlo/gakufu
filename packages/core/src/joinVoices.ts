// The voices of a staff made one. It returns a new score and says which
// measures it could not do, so that whoever asked can be told in words.

import { produce } from 'immer'
import { sortLowToHigh } from './edit.ts'
import {
  settled,
  stavesOf,
  type MarksRemoved,
  type StaffRef,
} from './marksRemoved.ts'
import {
  hasMarks,
  measureMetaAt,
  partAt,
  SPANS,
  staffMeasureAt,
  type Duration,
  type Event,
  type MeasureRef,
  type Score,
  type SpanFields,
  type TimeSignature,
} from './model.ts'
import { touchingEvent } from './navigate.ts'
import { midiNumber } from './pitch.ts'
import { eventsOf } from './repair.ts'
import { eventStarts, splitRest, tupletGroups } from './ticks.ts'
import { asFirstVoice, rest } from './fill.ts'
import { barTicks } from './write.ts'

// Why a measure still has two voices after they were to be made one: notes
// of both sound together, no rests fit between the notes of its tuplets, a
// rest has a mark that has no place in one voice, or a tie, a slur, a
// hairpin, or a pedal of the second voice goes on to a measure that keeps
// two.
export type VoicesApart = MeasureRef & {
  why: 'sound together' | 'in a tuplet' | 'marked rest' | 'goes on'
}

export type VoicesJoined = {
  score: Score
  // The measures that have one voice now and had more.
  joined: MeasureRef[]
  apart: VoicesApart[]
  removed: MarksRemoved
}

function sameLength(a: Duration, b: Duration): boolean {
  return (
    a.base === b.base &&
    a.dots === b.dots &&
    a.tuplet?.actual === b.tuplet?.actual &&
    a.tuplet?.normal === b.tuplet?.normal
  )
}

// Two notes or chords that start together and last as long, as one chord.
// The first voice's marks stay where both have one.
function chordOf(first: Event, second: Event): Event {
  const notes = first.notes.map((note) => ({ ...note }))
  for (const note of second.notes) {
    const has = notes.some(
      (own) => midiNumber(own) === midiNumber(note) && own.step === note.step,
    )
    if (!has) notes.push({ ...note })
  }
  sortLowToHigh(notes)
  const chord: Event = { ...second, ...first, notes }
  const articulations = new Set([
    ...(first.articulations ?? []),
    ...(second.articulations ?? []),
  ])
  if (articulations.size > 0) chord.articulations = [...articulations]
  const verses = new Set((first.lyrics ?? []).map(({ verse }) => verse))
  const lyrics = [
    ...(first.lyrics ?? []),
    ...(second.lyrics ?? []).filter(({ verse }) => !verses.has(verse)),
  ].toSorted((a, b) => a.verse - b.verse)
  if (lyrics.length > 0) chord.lyrics = lyrics
  return chord
}

// The slurs, hairpins, and pedals the first voice of a staff has in each
// measure or carries over its start, as `measure:kind`. One voice holds
// one of a kind at a time, so a second voice's cannot join them there.
function spansOfFirstVoice(score: Score, staff: StaffRef): Set<string> {
  const busy = new Set<string>()
  const { measures } = partAt(score, staff.part).staves[staff.staff] ?? {
    measures: [],
  }
  for (const fields of SPANS) {
    let open = false
    measures.forEach((measure, index) => {
      if (open) busy.add(`${index}:${fields.start}`)
      for (const event of measure.voices[0]?.events ?? []) {
        if (!event[fields.start] && !event[fields.end]) continue
        busy.add(`${index}:${fields.start}`)
        // A slur can end on the note the next one starts on. A hairpin or
        // a pedal on one event starts and ends there.
        open =
          event[fields.start] !== undefined &&
          (fields.start === 'slurStart' || !event[fields.end])
      }
    })
  }
  return busy
}

function withoutSpans(event: Event, kinds: SpanFields[]): Event {
  const plain = { ...event }
  for (const { start, end } of kinds) {
    delete plain[start]
    delete plain[end]
  }
  return plain
}

// The voices of a staff's measure without those of nothing but rests, unless
// a rest has a mark. Where all of them only rest, one is left.
export function soundingVoices<Line>(
  voices: Line[],
  eventsIn: (voice: Line) => Event[],
): Line[] {
  const sounding = voices.filter((voice) =>
    eventsIn(voice).some((event) => event.notes.length > 0 || hasMarks(event)),
  )
  return sounding.length > 0 ? sounding : voices.slice(0, 1)
}

type Placed = { start: number; end: number; event: Event }

// What a voice puts in the one line: its notes, its rests that have a mark,
// and those of a tuplet with either, since a tuplet stays whole.
function placedIn(events: Event[]): Placed[] {
  const starts = eventStarts({ events })
  const counts = (event: Event) => event.notes.length > 0 || hasMarks(event)
  const tuplets = tupletGroups(events).filter(({ from, to }) =>
    events.slice(from, to).some(counts),
  )
  return events.flatMap((event, index) =>
    counts(event) || tuplets.some(({ from, to }) => from <= index && index < to)
      ? [{ start: starts[index] ?? 0, end: starts[index + 1] ?? 0, event }]
      : [],
  )
}

// Two events that start together and last as long as one, or nothing when a
// mark on a rest would lose its place.
function merged(first: Event, second: Event): Event | undefined {
  if (first.notes.length > 0 && second.notes.length > 0) {
    return chordOf(first, second)
  }
  const [note, silent] =
    first.notes.length > 0 ? [first, second] : [second, first]
  return hasMarks(silent) ? undefined : note
}

// The voices of a measure in one line, with rests between the notes, or why
// they cannot be. Two events that sound together otherwise than as a chord
// need a voice each.
function inOneLine(
  voices: Event[][],
  bar: number,
  time: TimeSignature,
): Event[] | VoicesApart['why'] {
  const sounding = soundingVoices(voices, (events) => events)
  const [only = [], other] = sounding
  if (!other) return asFirstVoice(only, bar, time)
  const line: Placed[] = []
  // Sorting keeps the first voice's before the second's.
  for (const placed of sounding
    .flatMap(placedIn)
    .toSorted((a, b) => a.start - b.start)) {
    const last = line.at(-1)
    if (!last || placed.start >= last.end) {
      line.push({ ...placed })
      continue
    }
    const both = [last.event, placed.event]
    const isSameTime =
      placed.start === last.start &&
      sameLength(placed.event.duration, last.event.duration)
    const one = isSameTime ? merged(last.event, placed.event) : undefined
    if (one) last.event = one
    else if (both.every(({ notes }) => notes.length > 0)) {
      return 'sound together'
    } else {
      const isMarked = both.some(
        (event) => event.notes.length === 0 && hasMarks(event),
      )
      return isMarked ? 'marked rest' : 'in a tuplet'
    }
  }
  const events: Event[] = []
  let tick = 0
  for (const { start, end, event } of line) {
    const gap = splitRest(tick, start - tick, time)
    if (gap.remainder > 0) return 'in a tuplet'
    events.push(...gap.durations.map(rest), event)
    tick = end
  }
  return asFirstVoice(events, bar, time)
}

// The measures of a staff whose second voice goes on from one to the other
// in a tie, a slur, a hairpin, or a pedal, as pairs. A measure where that
// voice only rests is passed over.
function secondVoiceLinks(score: Score, staff: StaffRef): [number, number][] {
  const events = eventsOf(score, { ...staff, measure: 0, voice: 1 }).filter(
    ({ event }) => event.notes.length > 0 || hasMarks(event),
  )
  const open = new Set<string>()
  return events.flatMap(({ ref, event }, index): [number, number][] => {
    for (const { start, end } of SPANS) {
      // On one event a slur ends before the next starts, and the others
      // start before they end.
      if (event[end] && start === 'slurStart') open.delete(start)
      if (event[start]) open.add(start)
      if (event[end] && start !== 'slurStart') open.delete(start)
    }
    const next = events[index + 1]
    if (!next || next.ref.measure === ref.measure) return []
    const isTied =
      event.notes.some((note) => note.tieToNext) &&
      touchingEvent(score, ref) !== undefined
    return isTied || open.size > 0 ? [[ref.measure, next.ref.measure]] : []
  })
}

type Line = { ref: MeasureRef; events: Event[] }

// The lines that can be put in their measures: a measure is left when its
// second voice goes on to one that is left, or comes from one.
function withoutParted(
  score: Score,
  lines: Line[],
): { kept: Line[]; parted: MeasureRef[] } {
  const staffOf = ({ part, staff }: StaffRef) => `${part}:${staff}`
  const links = new Map(
    stavesOf(lines.map(({ ref }) => ref)).map((staff) => [
      staffOf(staff),
      secondVoiceLinks(score, staff),
    ]),
  )
  const parted: MeasureRef[] = []
  let kept = lines
  for (;;) {
    const places = new Set(
      kept.map(({ ref }) => `${staffOf(ref)}:${ref.measure}`),
    )
    const [whole, cut] = [true, false].map((isWhole) =>
      kept.filter(
        ({ ref }) =>
          (links.get(staffOf(ref)) ?? []).every(
            (pair) =>
              !pair.includes(ref.measure) ||
              pair.every((one) => places.has(`${staffOf(ref)}:${one}`)),
          ) === isWhole,
      ),
    )
    if (!whole || !cut || cut.length === 0) return { kept, parted }
    parted.push(...cut.map(({ ref }) => ref))
    kept = whole
  }
}

// Makes one voice of the voices in each of these measures of a staff. A
// voice of nothing but rests goes. Where two have notes, the notes are
// put in one line with rests between them, and two that start together
// and last as long become a chord. A measure that needs both voices keeps
// them, and is named in what is handed back with the reason. A slur, a
// hairpin, or a pedal of the second voice stays where the first has none of
// its kind, and is removed and counted where it has.
export function joinVoices(score: Score, measures: MeasureRef[]): VoicesJoined {
  const apart: VoicesApart[] = []
  const lines: Line[] = []
  const firstVoiceSpans = new Map(
    stavesOf(measures).map((staff) => [
      `${staff.part}:${staff.staff}`,
      spansOfFirstVoice(score, staff),
    ]),
  )
  for (const { part, staff, measure } of measures) {
    const ref = { part, staff, measure }
    const { voices } = staffMeasureAt(score, ref)
    if (voices.filter(({ events }) => events.length > 0).length < 2) continue
    const busy = firstVoiceSpans.get(`${part}:${staff}`)
    const taken = SPANS.filter((fields) =>
      busy?.has(`${measure}:${fields.start}`),
    )
    const { time } = measureMetaAt(score, measure)
    const line = inOneLine(
      voices.map(({ events }, voice) =>
        voice === 0
          ? events
          : events.map((event) => withoutSpans(event, taken)),
      ),
      barTicks(score, ref),
      time,
    )
    if (typeof line === 'string') apart.push({ ...ref, why: line })
    else lines.push({ ref, events: line })
  }
  const { kept, parted } = withoutParted(score, lines)
  apart.push(...parted.map((ref) => ({ ...ref, why: 'goes on' as const })))
  const edited = produce(score, (draft) => {
    for (const { ref, events } of kept) {
      staffMeasureAt(draft, ref).voices = [{ events }]
    }
  })
  return {
    ...settled(score, edited, measures),
    joined: kept.map(({ ref }) => ref),
    apart: apart.toSorted((a, b) => a.measure - b.measure),
  }
}
