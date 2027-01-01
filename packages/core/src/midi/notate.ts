// Writes the chords of a voice as events: in note values, with rests between
// them, tied over barlines, and in triplets where they start or end on one.

import type {
  Duration,
  Event,
  Note,
  Score,
  TimeSignature,
  VoiceRef,
} from '../model.ts'
import {
  DURATION_BASES,
  durationTicks,
  splitNote,
  splitRest,
  splitSpan,
  TICKS_PER_QUARTER,
} from '../ticks.ts'
import { rest } from '../fill.ts'
import { allRemoved, type MarksRemoved } from '../marksRemoved.ts'
import { tiedPieces, writeEvents } from '../write.ts'
import { barAt, type Bar } from './bars.ts'

export type WrittenChord = { start: number; end: number; notes: Note[] }

// Part of a measure, counted from its start: some notes, or none for a rest.
type Span = {
  start: number
  end: number
  notes: Note[]
  // The notes are struck in it, and not held on from before it.
  isStruck: boolean
  // The notes go on after it.
  isHeld: boolean
}

const TRIPLET = { actual: 3, normal: 2 }
const THIRTY_SECOND = TICKS_PER_QUARTER / 8

function writeSpan(span: Span, durations: Duration[]): Event[] {
  const [first] = durations
  if (!first) return []
  if (span.notes.length === 0) return durations.map(rest)
  const event = { duration: first, notes: span.notes }
  return tiedPieces(event, durations, span.isStruck, !span.isHeld)
}

function writePlain(span: Span, time: TimeSignature): Event[] {
  const split = span.notes.length === 0 ? splitRest : splitNote
  return writeSpan(
    span,
    split(span.start, span.end - span.start, time).durations,
  )
}

// A span inside the triplet that starts at `beat`. Its values are worked out
// at the length they would have outside it. A note is one value where it
// starts on a multiple of half of it. None is dotted, for a dotted one can
// leave the group short of a whole triplet.
function writeInTriplet(span: Span, beat: number): Event[] {
  const plain = (ticks: number) => (ticks * TRIPLET.actual) / TRIPLET.normal
  const start = plain(span.start - beat)
  const length = plain(span.end - span.start)
  const base = DURATION_BASES.find(
    (one) => durationTicks({ base: one, dots: 0 }) === length,
  )
  const isOneNote = span.notes.length > 0 && base && start % (length / 2) === 0
  const durations: Duration[] = isOneNote
    ? [{ base, dots: 0 }]
    : splitSpan(start, length).durations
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
  const add = (
    end: number,
    notes: Note[],
    isStruck = false,
    isHeld = false,
  ) => {
    if (end > at) spans.push({ start: at, end, notes, isStruck, isHeld })
    at = Math.max(at, end)
  }
  for (const { start, end, notes } of chords) {
    add(start - bar.start, [])
    const until = Math.min(end, bar.end) - bar.start
    add(until, notes, start >= bar.start, end > bar.end)
  }
  add(bar.end - bar.start, [])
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
      isStruck: span.isStruck && index === 0,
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
    return triplets.has(beat)
      ? writeInTriplet(span, beat)
      : writePlain(span, bar.time)
  })
}

// Writes a voice into a score from the measure of `ref` on, which is the
// first of the bars. A measure is written whole where a chord sounds in
// it, and left as it is where none does, unless it is one of `silent`: those
// are written as rests. `removed` is what was written over and could not stay.
export function writeChords(
  score: Score,
  ref: VoiceRef,
  chords: WrittenChord[],
  bars: Bar[],
  silent: ReadonlySet<number> = new Set(),
): { score: Score; removed: MarksRemoved } {
  const inBar = bars.map((): WrittenChord[] => [])
  for (const chord of chords) {
    const last = barAt(bars, chord.end - 1)
    for (let bar = barAt(bars, chord.start); bar <= last; bar += 1) {
      inBar[bar]?.push(chord)
    }
  }
  const isWritten = (bar: number) =>
    (inBar[bar]?.length ?? 0) > 0 || silent.has(bar)
  let written = score
  let removed: MarksRemoved = {}
  let from = 0
  while (from < bars.length) {
    // A stretch of measures that are written, or that are left.
    let to = from + 1
    while (to < bars.length && isWritten(to) === isWritten(from)) to += 1
    if (isWritten(from)) {
      const events = bars
        .slice(from, to)
        .flatMap((bar, index) => writeMeasure(inBar[from + index] ?? [], bar))
      const at = { ...ref, measure: ref.measure + from, tick: 0 }
      const stretch = writeEvents(written, at, events)
      written = stretch.score
      removed = allRemoved(removed, stretch.removed)
    }
    from = to
  }
  return { score: written, removed }
}
