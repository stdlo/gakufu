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
  type Tuplet,
} from './model.ts'
import { midiNumber } from './pitch.ts'
import { eventStarts } from './ticks.ts'
import { barTicks, fillerRests } from './write.ts'

// Why a measure still has two voices after they were to be made one.
export type VoicesApart = {
  measure: number
  why: 'sound together' | 'in a tuplet'
}

export type VoicesJoined = {
  score: Score
  // How many measures of a staff now have one voice that had more.
  joined: number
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

type Sounding = { start: number; end: number; event: Event }

// The notes of every voice of a measure in one line, or why they cannot
// be: two that start together and last as long are one chord, and two that
// sound together otherwise need a voice each.
function oneLine(voices: Event[][]): Sounding[] | VoicesApart['why'] {
  const sounding = voices
    .flatMap((events, voice) => {
      const starts = eventStarts({ events })
      return events.map((event, index) => ({
        start: starts[index] ?? 0,
        end: starts[index + 1] ?? 0,
        event,
        voice,
      }))
    })
    .filter(({ event }) => event.notes.length > 0)
    .toSorted((a, b) => a.start - b.start || a.voice - b.voice)
  const line: Sounding[] = []
  for (const { start, end, event } of sounding) {
    const last = line.at(-1)
    if (!last || start >= last.end) {
      line.push({ start, end, event })
    } else if (
      start === last.start &&
      sameLength(event.duration, last.event.duration)
    ) {
      last.event = chordOf(last.event, event)
    } else {
      return 'sound together'
    }
  }
  return line
}

// Rests for the time between two notes of a line: plain ones, or where
// those don't fit, ones of the tuplet beside them.
function restsBetween(
  start: number,
  length: number,
  time: TimeSignature,
  tuplet: Tuplet | undefined,
): Event[] | undefined {
  const plain = fillerRests(start, length, time, undefined)
  if (plain.remainder === 0) return plain.rests
  const fitted = fillerRests(start, length, time, tuplet)
  return fitted.remainder === 0 ? fitted.rests : undefined
}

// A line of notes with the rests that fill its measure, or nothing when
// the time between two of them cannot be written as rests.
function filled(
  line: Sounding[],
  bar: number,
  time: TimeSignature,
): Event[] | undefined {
  const events: Event[] = []
  let tick = 0
  for (const { start, end, event } of line) {
    const tuplet = event.duration.tuplet ?? events.at(-1)?.duration.tuplet
    const rests = restsBetween(tick, start - tick, time, tuplet)
    if (!rests) return undefined
    events.push(...rests, event)
    tick = end
  }
  const after = restsBetween(
    tick,
    Math.max(0, bar - tick),
    time,
    events.at(-1)?.duration.tuplet,
  )
  return after && [...events, ...after]
}

// Makes one voice of the voices in each of these measures of a staff. A
// voice of nothing but rests goes. Where two have notes, the notes are
// put in one line with rests between them, and two that start together
// and last as long become a chord. A measure where notes of different
// voices sound together otherwise needs both voices and keeps them, and is
// named in what is handed back. A slur, a hairpin, or a pedal of the second
// voice stays where the first has none of its kind, and is removed and
// counted where it has.
export function joinVoices(score: Score, measures: MeasureRef[]): VoicesJoined {
  let joined = 0
  const apart: VoicesApart[] = []
  const firstVoiceSpans = new Map(
    stavesOf(measures).map((staff) => [
      `${staff.part}:${staff.staff}`,
      spansOfFirstVoice(score, staff),
    ]),
  )
  const edited = produce(score, (draft) => {
    for (const ref of measures) {
      const measure = staffMeasureAt(draft, ref)
      const written = measure.voices.filter(({ events }) => events.length > 0)
      if (written.length < 2) continue
      const { time } = measureMetaAt(draft, ref.measure)
      const bar = barTicks(draft, ref)
      const busy = firstVoiceSpans.get(`${ref.part}:${ref.staff}`)
      const taken = SPANS.filter((fields) =>
        busy?.has(`${ref.measure}:${fields.start}`),
      )
      const line = oneLine(
        measure.voices.map(({ events }, voice) =>
          voice === 0
            ? events
            : events.map((event) => withoutSpans(event, taken)),
        ),
      )
      const events =
        typeof line === 'string' ? undefined : filled(line, bar, time)
      if (!events) {
        apart.push({
          measure: ref.measure,
          why: typeof line === 'string' ? line : 'in a tuplet',
        })
        continue
      }
      measure.voices = [{ events }]
      joined += 1
    }
  })
  return { ...settled(score, edited, measures), joined, apart }
}
