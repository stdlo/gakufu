// Finds a place in the measure for notes that start and end at any tick. Each
// quarter of a measure is divided into sixteenths or into a triplet,
// whichever its notes are nearest to. Places are in the model's ticks.

import { TICKS_PER_QUARTER } from '../ticks.ts'
import { barAt, type Bar } from './bars.ts'
import type { MidiNote } from './read.ts'

export type PlacedNote = MidiNote & {
  // Where the file has its start.
  played: number
}

// A quarter of a measure, or what is left over at the end of one.
type Beat = { start: number; end: number }

const SIXTEENTHS = 4
const TRIPLET = 3
const THIRTY_SECONDS = 8
const TRIPLET_SIXTEENTHS = 6

// The numbers of parts a quarter is divided into, the plainest first. The
// finer ones only serve a file whose notes are exactly in time: in one
// that was played, they would write down every unsteadiness.
const PLAYED_DIVISIONS = [SIXTEENTHS, TRIPLET]
const EXACT_DIVISIONS = [
  SIXTEENTHS,
  TRIPLET,
  THIRTY_SECONDS,
  TRIPLET_SIXTEENTHS,
]

// How notes are given their places: the numbers of parts a quarter may be
// divided into, the plainest first, and whether the notes end exactly
// where they are meant to.
export type Placing = { divisions: number[]; endsAreExact: boolean }

// How the notes of a file are placed, by whether its starts and its ends
// are exact.
export function filePlacing(exact: {
  starts: boolean
  ends: boolean
}): Placing {
  return {
    divisions: exact.starts ? EXACT_DIVISIONS : PLAYED_DIVISIONS,
    endsAreExact: exact.ends,
  }
}

// How far from its place a note may be and still count as exactly there:
// enough for a file that counts few ticks to a quarter, or ends each note
// a tick early.
export const EXACT = TICKS_PER_QUARTER / 96

function beatAt(bars: Bar[], tick: number): Beat {
  const bar = bars[barAt(bars, tick)] ?? { start: 0, end: TICKS_PER_QUARTER }
  const index = Math.floor((tick - bar.start) / TICKS_PER_QUARTER)
  const start = bar.start + index * TICKS_PER_QUARTER
  return { start, end: Math.min(bar.end, start + TICKS_PER_QUARTER) }
}

// The beat a note is let go in: one that ends on a beat ends the beat before.
function beatEndingAt(bars: Bar[], tick: number): Beat {
  return beatAt(bars, Math.max(0, tick - 1))
}

function pointsOf({ start, end }: Beat, divisions: number): number[] {
  const step = TICKS_PER_QUARTER / divisions
  const count = Math.ceil((end - start) / step)
  return [...Array.from({ length: count }, (_, i) => start + i * step), end]
}

function nearest(points: number[], tick: number): number {
  return points.reduce(
    (best, point) =>
      Math.abs(point - tick) < Math.abs(best - tick) ? point : best,
    Infinity,
  )
}

// The points of a beat that these places are nearest to: the plainest
// division they are all exactly on, or else the one with the least error.
function closestPoints(
  beat: Beat,
  ticks: number[],
  divisions: number[],
): number[] {
  // A beat cut short by the barline has no room for a triplet.
  const isWhole = beat.end - beat.start === TICKS_PER_QUARTER
  const choices = divisions
    .filter((count) => isWhole || count % TRIPLET !== 0)
    .map((count) => {
      const points = pointsOf(beat, count)
      const errors = ticks.map((tick) => Math.abs(nearest(points, tick) - tick))
      return {
        points,
        isExact: errors.every((error) => error <= EXACT),
        error: errors.reduce((sum, error) => sum + error ** 2, 0),
      }
    })
  const best =
    choices.find(({ isExact }) => isExact) ??
    choices.reduce((least, choice) =>
      choice.error < least.error ? choice : least,
    )
  return best.points
}

// Whether nearly all of these places are exact ones, as a notation program
// writes them and no one plays them. A few may not be, such as the notes of
// an ornament.
export function areExact(ticks: number[], bars: Bar[]): boolean {
  const exact = ticks.filter((tick) => {
    const beat = beatAt(bars, tick)
    return [THIRTY_SECONDS, TRIPLET_SIXTEENTHS].some(
      (count) => Math.abs(nearest(pointsOf(beat, count), tick) - tick) <= EXACT,
    )
  })
  return exact.length >= ticks.length * 0.9
}

// The most that a note is held on into the next, however long it is, for that
// to be a hand that was late to let go: half a beat.
const LATE = TICKS_PER_QUARTER / 2

// Notes are rarely held for all of their written length, so a note let go
// at a time that is not exact is held to the next note, or to the beat, when
// it goes most of the way there. One that runs into the next note a little
// is cut there.
function likelyEnd(note: MidiNote, starts: number[], bars: Bar[]) {
  const length = note.end - note.start
  const isWithin = (tick: number, share: number) =>
    Math.abs(tick - note.end) <= length * share
  const after = firstIndexFrom(starts, note.end)
  const next = nearest(
    starts.slice(Math.max(0, after - 1), after + 1),
    note.end,
  )
  const isHeldOver = note.end - next > LATE
  if (next > note.start && isWithin(next, 1 / 4) && !isHeldOver) return next
  const { start, end } = beatEndingAt(bars, note.end)
  const beat = nearest([start, end], note.end)
  return isWithin(beat, 1 / 10) ? beat : undefined
}

// The index of the first of some rising numbers that is at least `least`.
function firstIndexFrom(rising: number[], least: number): number {
  let [low, high] = [0, rising.length]
  while (low < high) {
    const middle = Math.floor((low + high) / 2)
    if ((rising[middle] ?? 0) < least) low = middle + 1
    else high = middle
  }
  return low
}

// The notes of one staff, each with its start and end moved to where they can
// be written.
export function placeNotes<Note extends MidiNote>(
  notes: Note[],
  bars: Bar[],
  { divisions, endsAreExact }: Placing,
): (Note & PlacedNote)[] {
  const places = new Map<number, { beat: Beat; ticks: number[] }>()
  const add = (beat: Beat, tick: number) => {
    const known = places.get(beat.start)
    if (known) known.ticks.push(tick)
    else places.set(beat.start, { beat, ticks: [tick] })
  }
  for (const { start, end } of notes) {
    add(beatAt(bars, start), start)
    if (endsAreExact) add(beatEndingAt(bars, end), end)
  }
  const points = new Map(
    [...places].map(([start, { beat, ticks }]) => [
      start,
      closestPoints(beat, ticks, divisions),
    ]),
  )
  // A beat in which nothing starts is divided the plainest way.
  const [plainest = SIXTEENTHS] = divisions
  const pointsAt = (beat: Beat) =>
    points.get(beat.start) ?? pointsOf(beat, plainest)

  const started = notes.map((note) => ({
    ...note,
    start: nearest(pointsAt(beatAt(bars, note.start)), note.start),
    played: note.start,
  }))
  const starts = [...new Set(started.map(({ start }) => start))].toSorted(
    (a, b) => a - b,
  )
  return started.map((note) => {
    const end =
      (endsAreExact ? undefined : likelyEnd(note, starts, bars)) ??
      nearest(pointsAt(beatEndingAt(bars, note.end)), note.end)
    if (end > note.start) return { ...note, end }
    // Too short to have a length of its own, so as short as its beat allows.
    const after = pointsAt(beatAt(bars, note.start))
    return { ...note, end: after.find((point) => point > note.start) ?? end }
  })
}
