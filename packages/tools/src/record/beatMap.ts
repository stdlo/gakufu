// Where the beats of a take are, which nobody played to a click: a few beats
// have a time of their own, and those between two of them are spread evenly.
// So a take that was played faster and slower keeps its beats.

import type { PlayedNote } from '@gakufu/core'

// A beat, counted from the first of the first measure, which is 0, and when it
// falls, in seconds from the start of the take.
export type BeatMark = { beat: number; time: number }

export type BeatMap = {
  // In their order, and never none.
  marks: [BeatMark, ...BeatMark[]]
  // Beats a minute from the last mark on.
  tempo: number
}

// Beats closer together than this are not beats.
const LEAST_SECONDS = 60 / 400
// A tap is on a note that starts this near to it.
const TAP_REACH_SECONDS = 0.09
// A beat this near to where its neighbours put it needs no mark.
const EVEN_SECONDS = 0.045
// Two times are the same within this, as sums of fractions are.
const SAME_SECONDS = 1e-6
// A gap between two taps this many times as long as the one before it has a
// beat in it that was not tapped.
const MISSED = 1.6

type Line = { from: BeatMark; secondsABeat: number }

function lineThrough(from: BeatMark, to: BeatMark): Line {
  const secondsABeat = (to.time - from.time) / (to.beat - from.beat)
  return { from, secondsABeat }
}

// The even beats that a place is among: `isPast` says of a mark whether the
// place comes after it.
function lineAt(map: BeatMap, isPast: (mark: BeatMark) => boolean): Line {
  const { marks, tempo } = map
  const after = marks.findIndex((mark) => !isPast(mark))
  const [first, second] = marks
  if (after === -1 || !second) {
    return { from: marks.at(-1) ?? first, secondsABeat: 60 / tempo }
  }
  if (after === 0) return lineThrough(first, second)
  return lineThrough(marks[after - 1] ?? first, marks[after] ?? second)
}

export function timeOfBeat(map: BeatMap, beat: number): number {
  const line = lineAt(map, (mark) => mark.beat < beat)
  return line.from.time + (beat - line.from.beat) * line.secondsABeat
}

// The beat at a time, with how much of it is over.
export function beatAtTime(map: BeatMap, time: number): number {
  const line = lineAt(map, (mark) => mark.time < time)
  return line.from.beat + (time - line.from.time) / line.secondsABeat
}

export function steadyBeats(first: number, tempo: number): BeatMap {
  return { marks: [{ beat: 0, time: first }], tempo }
}

// Puts one beat at a time, as near as the marked beats beside it let it. Those
// between it and them are spread again. With no mark after it, all that follow
// go at the tempo that leads up to it. A beat that stays where it is gives the
// very map it was given.
export function withBeatAt(map: BeatMap, beat: number, time: number): BeatMap {
  const before = map.marks.filter((mark) => mark.beat < beat)
  const after = map.marks.filter((mark) => mark.beat > beat)
  const last = before.at(-1)
  const [next] = after
  const earliest = last
    ? last.time + (beat - last.beat) * LEAST_SECONDS
    : -Infinity
  const latest = next
    ? next.time - (next.beat - beat) * LEAST_SECONDS
    : Infinity
  const mark = { beat, time: Math.max(earliest, Math.min(latest, time)) }
  if (Math.abs(mark.time - timeOfBeat(map, beat)) < SAME_SECONDS) return map
  const [first = mark, ...others] = [...before, mark, ...after]
  const tempo =
    last && !next ? 60 / lineThrough(last, mark).secondsABeat : map.tempo
  return { marks: [first, ...others], tempo }
}

function eachMark(
  { marks: [first, ...others] }: BeatMap,
  change: (mark: BeatMark) => BeatMark,
): BeatMap['marks'] {
  return [change(first), ...others.map(change)]
}

// Makes the beat nearest to a time the first of a measure, and moves all of
// them by what is left, so that it falls at that time. The first where it is
// already gives the very map it was given.
export function withFirstAt(map: BeatMap, time: number): BeatMap {
  const nearest = Math.round(beatAtTime(map, time))
  const off = time - timeOfBeat(map, nearest)
  if (nearest === 0 && Math.abs(off) < SAME_SECONDS) return map
  const marks = eachMark(map, (mark) => ({
    beat: mark.beat - nearest,
    time: mark.time + off,
  }))
  return { ...map, marks }
}

// Twice as many beats, or with a half, half as many.
export function withTimesAsMany(map: BeatMap, times: number): BeatMap {
  const marks = eachMark(map, ({ beat, time }) => ({
    beat: beat * times,
    time,
  }))
  return { marks, tempo: map.tempo * times }
}

// Beats that were guessed, with one for every two, or two for every one, until
// they are as near as they can be to the tempo that was meant.
export function nearTempo(map: BeatMap, tempo: number): BeatMap {
  const doublings = Math.round(Math.log2(tempo / map.tempo))
  return withTimesAsMany(map, 2 ** doublings)
}

// The fewest of these beats that put every other within a moment of where it
// is, by Douglas and Peucker's way of drawing a line with fewer points.
function fewestMarks(beats: BeatMark[]): BeatMark[] {
  const [first] = beats
  const last = beats.at(-1)
  if (!first || !last || beats.length < 3) return beats
  const { secondsABeat } = lineThrough(first, last)
  const off = beats.map(({ beat, time }) =>
    Math.abs(time - first.time - (beat - first.beat) * secondsABeat),
  )
  const most = Math.max(...off)
  if (most <= EVEN_SECONDS) return [first, last]
  const at = off.indexOf(most)
  return [
    ...fewestMarks(beats.slice(0, at + 1)),
    ...fewestMarks(beats.slice(at)).slice(1),
  ]
}

// A map through beats that were found, or nothing where there are too few to
// say how fast they go.
export function mapThrough(beats: BeatMark[]): BeatMap | undefined {
  const [first, ...others] = fewestMarks(beats)
  const last = others.at(-1)
  if (!first || !last) return undefined
  const { secondsABeat } = lineThrough(others.at(-2) ?? first, last)
  return { marks: [first, ...others], tempo: 60 / secondsABeat }
}

// The start among `starts` that is nearest to a time, when one is near enough.
export function nearestStart(
  starts: number[],
  time: number,
  within: number,
): number | undefined {
  const [nearest] = starts
    .filter((start) => Math.abs(start - time) <= within)
    .toSorted((a, b) => Math.abs(a - time) - Math.abs(b - time))
  return nearest
}

// The beats that somebody tapped along to a take, the first of which is the
// first of a measure. Nobody taps exactly, so a tap beside the start of a note
// is taken to be on it.
export function tappedBeats(
  taps: number[],
  notes: PlayedNote[],
): BeatMap | undefined {
  const starts = notes.map(({ start }) => start)
  const times = taps
    .map((tap) => nearestStart(starts, tap, TAP_REACH_SECONDS) ?? tap)
    .filter((time, index, all) => time > (all[index - 1] ?? -Infinity))
  let beat = 0
  let usual = Infinity
  const beats = times.map((time, index) => {
    const gap = time - (times[index - 1] ?? time)
    if (index > 0) {
      const passed = gap > usual * MISSED ? Math.round(gap / usual) : 1
      beat += passed
      usual = gap / passed
    }
    return { beat, time }
  })
  return mapThrough(beats)
}

// The notes with their times in beats.
export function inBeats<Note extends PlayedNote>(
  notes: Note[],
  map: BeatMap,
): Note[] {
  return notes.map((note) => ({
    ...note,
    start: beatAtTime(map, note.start),
    end: beatAtTime(map, note.end),
  }))
}
