// A passage of a score played by itself, as it is printed: each of its
// measures once, whatever repeats, endings, and jumps are written in it.

import { measureMetaAt, voiceAt, type EventRef, type Score } from './model.ts'
import {
  performAsPrinted,
  playedTicks,
  secondsAt,
  timeOfEvent,
  type PerformedNote,
  type Performance,
} from './performance.ts'
import { midiNumber } from './pitch.ts'
import { ticksPerSecond, type ClickBeat } from './take/bars.ts'
import { beatOf, durationTicks, eventStarts, measureTicks } from './ticks.ts'

// From a tick of one measure up to a tick of another or of the same one, or
// to that one's end, whatever its notes come to last.
export type Passage = {
  first: number
  from: number
  last: number
  to: number | 'end'
}

export function wholeMeasures(first: number, last: number): Passage {
  return { first, from: 0, last, to: 'end' }
}

// From the start of one event to the end of another, which is the same one
// or comes after it.
export function passageBetween(
  score: Score,
  first: EventRef,
  last: EventRef,
): Passage {
  const from = eventStarts(voiceAt(score, first))[first.event] ?? 0
  const to = eventStarts(voiceAt(score, last))[last.event + 1] ?? Infinity
  return {
    first: first.measure,
    from,
    last: last.measure,
    to: to < playedTicks(score, last.measure) ? to : 'end',
  }
}

// The passage as far as a score has it, which may have been changed since:
// where a measure is gone or is shorter than it was, the nearest there is.
export function passageWithin(score: Score, passage: Passage): Passage {
  const last = Math.min(passage.last, score.measures.length - 1)
  const first = Math.min(passage.first, last)
  const { from, to } = passage
  const hasStart = first === passage.first && from < playedTicks(score, first)
  const hasEnd =
    last === passage.last && to !== 'end' && to < playedTicks(score, last)
  return {
    first,
    from: hasStart ? from : 0,
    last,
    to: hasEnd ? to : 'end',
  }
}

function isSamePlaying(a: Score, at: number, b: Score, to: number): boolean {
  const pitches = (score: Score, measure: number) =>
    score.parts.map(({ staves }) =>
      staves.map(({ measures }) =>
        measures[measure]?.voices.map(({ events }) =>
          events.map(({ notes }) => notes.map(midiNumber)),
        ),
      ),
    )
  return JSON.stringify(pitches(a, at)) === JSON.stringify(pitches(b, to))
}

// Where a measure of a score is in one made from it by adding measures in one
// place or taking some out, or nothing when it is gone. An edit leaves the
// measures it does not touch as they are, and may only take a tie or a slur
// off those beside the place.
function placeIn(now: Score, before: Score, at: number): number | undefined {
  const moved = at + now.measures.length - before.measures.length
  const isUntouched = (to: number) =>
    before.parts.some(({ staves }, part) =>
      staves.some(({ measures }, staff) => {
        const measure = measures[at]
        const there = now.parts[part]?.staves[staff]?.measures[to]
        return measure !== undefined && measure === there
      }),
    )
  return (
    [at, moved].find(isUntouched) ??
    [at, moved].find((to) => isSamePlaying(before, at, now, to))
  )
}

// The passage of a score in one made from it by an edit: on the same music,
// wherever measures added or taken out before it moved that. Of a passage
// that lost some of its measures it is what is left, and of one that lost
// them all the nearest there is.
export function passageAfter(
  now: Score,
  before: Score,
  passage: Passage,
): Passage {
  if (now.measures.length === before.measures.length) {
    return passageWithin(now, passage)
  }
  const { first, from, last, to } = passage
  const left = Array.from({ length: last - first + 1 }, (_, index) =>
    placeIn(now, before, first + index),
  )
  const start = left.find((place) => place !== undefined)
  const end = left.findLast((place) => place !== undefined)
  if (start === undefined || end === undefined) {
    return passageWithin(now, passage)
  }
  return passageWithin(now, {
    first: start,
    from: left[0] === undefined ? 0 : from,
    last: end,
    to: left.at(-1) === undefined ? 'end' : to,
  })
}

// Far shorter than any note: it only forgives rounding.
const SAME_TIME = 1e-6

// A note as it is from a moment on, where a finger has gone on along its
// string: the last note it has reached by then, with what is still to come.
function reachedBy(note: PerformedNote, moment: number): PerformedNote {
  const { moves = [] } = note
  const index = moves.findLastIndex(
    ({ to, source }) => source && to < moment + SAME_TIME,
  )
  const { midi, source } = moves[index] ?? {}
  if (midi === undefined || !source) return note
  return { ...note, midi, source, moves: moves.slice(index + 1) }
}

// The passage as it sounds, from its own start. Every part is heard in it. A
// note that is under way where it starts is struck there, as is one that a
// finger goes on to from before it, and one that goes on past its end, by its length, a tie, or the pedal, ends with it. Small
// notes go with the note they stand before: those of its first note may start
// before zero, and those of the note after it are left out.
export function performPassage(score: Score, passage: Passage): Performance {
  const whole = performAsPrinted(score)
  const { first, from, last, to } = passage
  const opening = whole.measures[first]
  const closing = whole.measures[last]
  if (!opening || !closing) {
    throw new RangeError(`No measures ${first} to ${last}`)
  }
  const start = secondsAt(opening, from)
  const end =
    to === 'end' ? closing.start + closing.length : secondsAt(closing, to)
  const length = end - start

  function cut(note: PerformedNote): PerformedNote[] {
    const leadsTo = note.isGrace
      ? timeOfEvent(score, whole, note.source)
      : undefined
    if (leadsTo !== undefined && leadsTo > end - SAME_TIME) return []
    const leadsIn = leadsTo !== undefined && leadsTo > start - SAME_TIME
    const earliest = leadsIn ? -Infinity : 0
    const begins = Math.max(earliest, note.start - start)
    const ends = Math.min(length, note.start + note.length - start)
    if (ends - begins < SAME_TIME) return []
    const { sounds, slur, moves = [], ...rest } = reachedBy(note, start)
    const movesHere = moves
      .filter(({ from }) => from < end - SAME_TIME)
      .map((move) => ({
        ...move,
        from: move.from - start,
        to: move.to - start,
      }))
    const rings =
      sounds === undefined
        ? undefined
        : Math.min(length, note.start + sounds - start) - begins
    return [
      {
        ...rest,
        start: begins,
        length: ends - begins,
        ...(rings !== undefined && { sounds: rings }),
        ...(movesHere.length > 0 && { moves: movesHere }),
        // A slur over either end of the passage joins nothing there: the
        // next round starts afresh.
        ...(slur && {
          slur: {
            fromBefore: slur.fromBefore && begins > SAME_TIME,
            toNext: slur.toNext && ends < length - SAME_TIME,
          },
        }),
      },
    ]
  }

  return {
    // One struck at the start began before the small notes that lead to it.
    notes: whole.notes.flatMap(cut).toSorted((a, b) => a.start - b.start),
    measures: whole.measures
      .slice(first, last + 1)
      .map((measure) => ({ ...measure, start: measure.start - start })),
    pedals: whole.pedals
      .map(({ part, down, up }) => ({
        part,
        down: Math.max(0, down - start),
        up: Math.min(length, up - start),
      }))
      .filter(({ down, up }) => up - down > SAME_TIME),
    length,
  }
}

// The beats that count one measure in to a passage, in its time and at the
// tempo it starts at, in seconds from its start and so all below zero. They
// fall where the passage's own beats would, so one that starts on the third
// beat, as a pickup may, is counted "three, four, one, two".
export function beatsBefore(score: Score, passage: Passage): ClickBeat[] {
  const { time, pickup } = measureMetaAt(score, passage.first)
  const played = performAsPrinted(score).measures[passage.first]
  if (!played) return []
  const { tempo } =
    played.steps?.findLast((step) => step.from <= passage.from) ?? played
  const whole = measureTicks(time)
  const beat = durationTicks(beatOf(time))
  const missing = pickup ? whole - playedTicks(score, passage.first) : 0
  const start = missing + passage.from
  const beats: ClickBeat[] = []
  // The barline before the passage's own measure is at tick 0.
  for (
    let tick = Math.ceil((start - whole) / beat) * beat;
    tick < start;
    tick += beat
  ) {
    beats.push({
      time: (tick - start) / ticksPerSecond(tempo),
      isDownbeat: tick % whole === 0,
    })
  }
  return beats
}
