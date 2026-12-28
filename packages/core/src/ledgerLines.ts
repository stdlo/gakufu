// "Fewer ledger lines": octave lines put where a staff's notes are written
// far outside it.

import type {
  OctaveLine,
  OctaveLineKind,
  Score,
  Staff,
  StaffTime,
} from './model.ts'
import {
  addOctaveLines,
  isEarlier,
  withoutOctaveLine,
  type StaffRef,
  type StaffStretch,
} from './octaveLines.ts'
import { staffLine } from './staff.ts'
import { eventStarts, measureTicks, voiceTicks } from './ticks.ts'

// A note that needs more ledger lines than this is hard to read, and is what
// an octave line is for.
const MOST_LEDGER_LINES = 3
// An octave line is seldom used for a single note: it is for a passage of
// several.
const FEWEST_NOTES = 3
// From a staff line to the same note an octave away, in half spaces.
const OCTAVE = 7

// How many ledger lines a note needs at a place on the staff, in half spaces
// below its top line: the bottom line is 8.
function ledgerLines(line: number): number {
  if (line < 0) return Math.floor(-line / 2)
  return line > 8 ? Math.floor((line - 8) / 2) : 0
}

// The notes of a staff that start together, in either voice.
type Moment = {
  at: StaffTime
  // From the start of the staff, in ticks.
  start: number
  end: number
  // Where each note is written with no octave line, in half spaces below
  // the top line.
  lines: number[]
  // How long a whole measure is here.
  measure: number
}

function momentsOf(score: Score, staff: Staff, over: StaffStretch): Moment[] {
  const moments = new Map<number, Moment>()
  let measureStart = 0
  staff.measures.forEach((measure, index) => {
    const meta = score.measures[index]
    for (const voice of measure.voices) {
      const starts = eventStarts(voice)
      voice.events.forEach((event, at) => {
        const tick = starts[at] ?? 0
        const time = { measure: index, tick }
        const isInside = !isEarlier(time, over.from) && isEarlier(time, over.to)
        if (event.notes.length === 0 || !isInside) return
        const start = measureStart + tick
        const moment = moments.get(start) ?? {
          at: time,
          start,
          end: start,
          lines: [],
          measure: meta ? measureTicks(meta.time) : 0,
        }
        moment.end = Math.max(moment.end, measureStart + (starts[at + 1] ?? 0))
        moment.lines.push(
          ...event.notes.map((note) => staffLine(measure.clef, note)),
        )
        moments.set(start, moment)
      })
    }
    measureStart += Math.max(...measure.voices.map(voiceTicks))
  })
  return [...moments.values()].toSorted((a, b) => a.start - b.start)
}

// Whether every note of a moment reads within the ledger lines allowed
// when it is written so many octaves below where it sounds.
function reads({ lines }: Moment, octaves: number): boolean {
  return lines.every(
    (line) => ledgerLines(line + octaves * OCTAVE) <= MOST_LEDGER_LINES,
  )
}

// How many octaves below where they sound a moment's notes are written to
// be read: none when they read as they are, and none either when no one
// line brings them all within reach, as for a chord that spans the staff.
function octavesFor(moment: Moment): number {
  if (reads(moment, 0)) return 0
  const isHigh = ledgerLines(Math.min(...moment.lines, 0)) > MOST_LEDGER_LINES
  const ways = isHigh ? [1, 2] : [-1, -2]
  return ways.find((octaves) => reads(moment, octaves)) ?? 0
}

const KINDS: Record<number, OctaveLineKind> = {
  1: '8va',
  2: '15ma',
  [-1]: '8vb',
  [-2]: '15mb',
}

// The moment a time in ticks from the start of the staff is at.
function timeAt(staff: Staff, ticks: number): StaffTime {
  let start = 0
  for (const [measure, { voices }] of staff.measures.entries()) {
    const length = Math.max(...voices.map(voiceTicks))
    if (ticks <= start + length) return { measure, tick: ticks - start }
    start += length
  }
  return { measure: staff.measures.length - 1, tick: ticks - start }
}

// Whether a moment that reads without a line belongs under its neighbour's
// all the same: it is written outside the staff on the line's side, reads
// under the line, and no whole measure lies between the two.
function joins(moment: Moment, neighbour: Moment, octaves: number): boolean {
  const outside =
    octaves > 0
      ? ledgerLines(Math.min(...moment.lines, 0))
      : ledgerLines(Math.max(...moment.lines, 8))
  const [earlier, later] =
    moment.start < neighbour.start ? [moment, neighbour] : [neighbour, moment]
  return (
    outside > 0 &&
    reads(moment, octaves) &&
    later.start - earlier.end < moment.measure
  )
}

// The octave lines an engraver would give a stretch of a staff. A line
// starts on a note that needs more than three ledger lines and ends with
// the last such note, running on over the notes and short rests between
// them. It stops where a whole measure goes by without a note that needs
// it, or at a note that would be badly written under it, so that no line
// starts and stops with every measure. It takes in the notes before and
// after it that are written outside the staff on its side, which would
// read as a leap beside notes moved an octave. One for fewer than three
// notes, or one that most of its notes do not need, is not drawn: those
// notes keep their ledger lines.
function linesFor(score: Score, staff: Staff, over: StaffStretch) {
  const moments = momentsOf(score, staff, over)
  const lines: OctaveLine[] = []
  // The first moment that is under no line yet.
  let free = 0
  let first = 0
  while (first < moments.length) {
    const start = moments[first]
    const octaves = start ? octavesFor(start) : 0
    if (!start || octaves === 0) {
      first += 1
      continue
    }
    let last = first
    let needing = 1
    for (let next = first + 1; next < moments.length; next += 1) {
      const moment = moments[next]
      const lastNeeding = moments[last]
      if (!moment || !lastNeeding || !reads(moment, octaves)) break
      if (moment.start - lastNeeding.end >= moment.measure) break
      if (octavesFor(moment) !== 0) {
        last = next
        needing += 1
      }
    }
    let head = first
    let tail = last
    const isMostly = () => needing * 2 > tail - head + 2
    const joinsAt = (index: number, neighbour: number) => {
      const moment = moments[index]
      const beside = moments[neighbour]
      return moment && beside && isMostly() && joins(moment, beside, octaves)
    }
    while (head > free && joinsAt(head - 1, head)) head -= 1
    while (joinsAt(tail + 1, tail)) tail += 1
    const from = moments[head]
    const end = moments[tail]
    const after = moments[tail + 1]
    const kind = KINDS[octaves]
    const count = tail - head + 1
    if (from && end && kind && count >= FEWEST_NOTES && needing * 2 > count) {
      const until = Math.min(end.end, after?.start ?? Infinity)
      lines.push({ kind, from: from.at, to: timeAt(staff, until) })
      first = tail + 1
      free = first
    } else {
      first += 1
    }
  }
  return lines
}

// Puts under octave lines the notes of a stretch of a staff, or with none
// of all of it, that are written more than three ledger lines from it. A
// line that is there already is one somebody chose, so it stays as it is
// and only the notes under no line are looked at. Returns the lines it put
// there with the score.
export function fewerLedgerLines(
  score: Score,
  ref: StaffRef,
  stretch?: StaffStretch,
): { score: Score; lines: OctaveLine[] } {
  const staff = score.parts[ref.part]?.staves[ref.staff]
  if (!staff) throw new RangeError(`No staff ${ref.staff} in part ${ref.part}`)
  const whole = {
    from: { measure: 0, tick: 0 },
    to: { measure: staff.measures.length - 1, tick: Infinity },
  }
  const lines = withoutOctaveLine(staff, stretch ?? whole).flatMap((free) =>
    linesFor(score, staff, free),
  )
  return { score: addOctaveLines(score, ref, lines), lines }
}
