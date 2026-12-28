// Writes the chords of a voice as events: in note values, with rests between
// them, tied over barlines, and in triplets where they start or end on one.

import type { Duration, Event, Note, Score, VoiceRef } from '../model.ts'
import {
  DURATION_BASES,
  durationTicks,
  splitSpan,
  TICKS_PER_QUARTER,
} from '../ticks.ts'
import { rest, tiedPieces, writeEvents } from '../write.ts'
import { barAt, type Bar } from './bars.ts'

export type WrittenChord = { start: number; end: number; notes: Note[] }

// Part of a measure, counted from its start: some notes, or none for a rest.
type Span = {
  start: number
  end: number
  notes: Note[]
  // The notes go on after it.
  isHeld: boolean
}

const TRIPLET = { actual: 3, normal: 2 }
const THIRTY_SECOND = TICKS_PER_QUARTER / 8

// The note values a held note is written in: one, dotted if need be, unless
// it starts at a place finer than half of that value, where a reader could
// not see the beat.
function noteValues(start: number, length: number, dots: 0 | 1): Duration[] {
  const single = DURATION_BASES.flatMap((base): Duration[] =>
    dots === 0
      ? [{ base, dots: 0 }]
      : [
          { base, dots: 0 },
          { base, dots: 1 },
        ],
  ).find(
    (duration) =>
      durationTicks(duration) === length &&
      start % (durationTicks({ base: duration.base, dots: 0 }) / 2) === 0,
  )
  return single ? [single] : splitSpan(start, length).durations
}

function writeSpan(span: Span, durations: Duration[]): Event[] {
  const [first] = durations
  if (!first) return []
  if (span.notes.length === 0) return durations.map(rest)
  const event = { duration: first, notes: span.notes }
  return tiedPieces(event, durations, false, !span.isHeld)
}

function writePlain(span: Span): Event[] {
  const length = span.end - span.start
  return writeSpan(
    span,
    span.notes.length === 0
      ? splitSpan(span.start, length).durations
      : noteValues(span.start, length, 1),
  )
}

// A span inside the triplet that starts at `beat`. Its values are worked out
// at the length they would have outside it. None is dotted, for a dotted one
// can leave the group short of a whole triplet.
function writeInTriplet(span: Span, beat: number): Event[] {
  const plain = (ticks: number) => (ticks * TRIPLET.actual) / TRIPLET.normal
  const start = plain(span.start - beat)
  const length = plain(span.end - span.start)
  const durations =
    span.notes.length === 0
      ? splitSpan(start, length).durations
      : noteValues(start, length, 0)
  return writeSpan(
    span,
    durations.map((duration) => ({ ...duration, tuplet: { ...TRIPLET } })),
  )
}

// The chords of one measure with the rests between them, together as long as
// the measure.
function spansOf(chords: WrittenChord[], bar: Bar): Span[] {
  const spans: Span[] = []
  let at = 0
  const add = (end: number, notes: Note[], isHeld: boolean) => {
    if (end > at) spans.push({ start: at, end, notes, isHeld })
    at = Math.max(at, end)
  }
  for (const { start, end, notes } of chords) {
    add(start - bar.start, [], false)
    add(Math.min(end, bar.end) - bar.start, notes, end > bar.end)
  }
  add(bar.end - bar.start, [], false)
  return spans
}

// Cuts spans in two where a triplet starts or ends inside them.
function cutAt(spans: Span[], places: number[]): Span[] {
  return spans.flatMap((span) => {
    const cuts = places.filter((at) => at > span.start && at < span.end)
    return [...cuts, span.end].map((end, index) => ({
      ...span,
      start: cuts[index - 1] ?? span.start,
      end,
      isHeld: span.isHeld || end < span.end,
    }))
  })
}

function writeMeasure(chords: WrittenChord[], bar: Bar): Event[] {
  const spans = spansOf(chords, bar)
  const beatOf = (tick: number) =>
    Math.floor(tick / TICKS_PER_QUARTER) * TICKS_PER_QUARTER
  // The beats in which something starts where no plain note value does.
  const triplets = new Set(
    spans
      .filter(({ start }) => start % (THIRTY_SECOND / 2) !== 0)
      .map(({ start }) => beatOf(start)),
  )
  const edges = [...triplets].flatMap((at) => [at, at + TICKS_PER_QUARTER])
  return cutAt(spans, [...new Set(edges)]).flatMap((span) => {
    const beat = beatOf(span.start)
    return triplets.has(beat) ? writeInTriplet(span, beat) : writePlain(span)
  })
}

// Writes a voice into a score from the measure of `ref` on, which is the
// first of the bars. A measure is written whole where a chord sounds in
// it, and left as it is where none does.
export function writeChords(
  score: Score,
  ref: VoiceRef,
  chords: WrittenChord[],
  bars: Bar[],
): Score {
  const inBar = bars.map((): WrittenChord[] => [])
  for (const chord of chords) {
    const last = barAt(bars, chord.end - 1)
    for (let bar = barAt(bars, chord.start); bar <= last; bar += 1) {
      inBar[bar]?.push(chord)
    }
  }
  let written = score
  let from = 0
  while (from < bars.length) {
    // A stretch of measures with notes, or without.
    const isUsed = (inBar[from]?.length ?? 0) > 0
    let to = from + 1
    while (to < bars.length && (inBar[to]?.length ?? 0) > 0 === isUsed) to += 1
    if (isUsed) {
      const events = bars
        .slice(from, to)
        .flatMap((bar, index) => writeMeasure(inBar[from + index] ?? [], bar))
      const at = { ...ref, measure: ref.measure + from, tick: 0 }
      written = writeEvents(written, at, events).score
    }
    from = to
  }
  return written
}
