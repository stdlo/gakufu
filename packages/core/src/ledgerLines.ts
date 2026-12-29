// "Fewer ledger lines": octave lines put where a staff's notes are written
// far outside it.

import { clefsOfEvents } from './clefs.ts'
import type {
  Clef,
  OctaveLine,
  OctaveLineKind,
  Score,
  Staff,
  StaffTime,
} from './model.ts'
import {
  addOctaveLines,
  isEarlier,
  settledTime,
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
  // Where each note is written under its clef with no octave line, in half
  // spaces below the top line.
  lines: number[]
  clef: Clef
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
      const clefs = clefsOfEvents(measure, voice)
      voice.events.forEach((event, at) => {
        const tick = starts[at] ?? 0
        const time = { measure: index, tick }
        const isInside = !isEarlier(time, over.from) && isEarlier(time, over.to)
        if (event.notes.length === 0 || !isInside) return
        const start = measureStart + tick
        const clef = clefs[at] ?? measure.clef
        const moment = moments.get(start) ?? {
          at: time,
          start,
          end: start,
          lines: [],
          clef,
          measure: meta ? measureTicks(meta.time) : 0,
        }
        moment.end = Math.max(moment.end, measureStart + (starts[at + 1] ?? 0))
        moment.lines.push(...event.notes.map((note) => staffLine(clef, note)))
        moments.set(start, moment)
      })
    }
    measureStart += Math.max(...measure.voices.map(voiceTicks))
  })
  return [...moments.values()].toSorted((a, b) => a.start - b.start)
}

// The most ledger lines any note of a moment has when it is written so
// many octaves below where it sounds.
function ledgersOf({ lines }: Moment, octaves: number): number {
  return Math.max(...lines.map((line) => ledgerLines(line + octaves * OCTAVE)))
}

// Whether every note of a moment reads within the ledger lines allowed
// when it is written so many octaves below where it sounds.
function reads(moment: Moment, octaves: number): boolean {
  return ledgersOf(moment, octaves) <= MOST_LEDGER_LINES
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

// A line over the staff is for a treble clef, and one under it for the bass
// clef. Low notes on a treble staff and high ones on a bass staff are
// written with a change of clef, or on the other staff of a piano.
function suits(clef: Clef, octaves: number): boolean {
  return (clef === 'bass') === octaves < 0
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

// Whether a moment can be written under the same line as the one before
// it: it reads there, its clef takes such a line, and less than a whole
// measure of silence lies between the two.
function goesOn(before: Moment, moment: Moment, octaves: number): boolean {
  return (
    reads(moment, octaves) &&
    suits(moment.clef, octaves) &&
    moment.start - before.end < moment.measure
  )
}

// Whether a moment that reads without a line is written on the line's side
// of the staff, outside it, so that it would read as a leap beside notes
// moved an octave.
function hangs(moment: Moment, octaves: number): boolean {
  const outside =
    octaves > 0
      ? ledgerLines(Math.min(...moment.lines, 0))
      : ledgerLines(Math.max(...moment.lines, 8))
  return outside > 0
}

// How far it is from one moment to another, in staff places between their
// notes farthest out on a line's side.
function leap(a: Moment, b: Moment, octaves: number): number {
  const outermost = ({ lines }: Moment) =>
    octaves > 0 ? Math.min(...lines) : Math.max(...lines)
  return Math.abs(outermost(a) - outermost(b))
}

// What a line of so many octaves does for a moment: 1 for one that cannot
// be read without it, -1 for one that reads without it and has more ledger
// lines under it, and 0 for one it leaves as easy to read.
function gain(moment: Moment, octaves: number): number {
  if (octavesFor(moment) !== 0) return 1
  return ledgersOf(moment, octaves) > ledgersOf(moment, 0) ? -1 : 0
}

// A run of moments from `first` on that a line of so many octaves is worth
// drawing over: where it ends, and how many of its moments need the line.
// The line ends on a moment that needs it, has at least three moments, and
// more that need it than do not. Of such ends it has the one where it has
// helped the most moments over those it has made harder to read, and the
// later of two that are as good.
function runFrom(
  moments: Moment[],
  first: number,
  octaves: number,
): { last: number; needing: number } | undefined {
  let run: { last: number; needing: number } | undefined
  let best = -Infinity
  let worth = 0
  let needing = 0
  for (let next = first; next < moments.length; next += 1) {
    const moment = moments[next]
    const before = moments[next - 1]
    if (!moment) break
    if (next > first && before && !goesOn(before, moment, octaves)) break
    const helped = gain(moment, octaves)
    worth += helped
    if (helped < 1) continue
    needing += 1
    const count = next - first + 1
    if (count >= FEWEST_NOTES && needing * 2 > count && worth >= best) {
      best = worth
      run = { last: next, needing }
    }
  }
  return run
}

// The octave lines an engraver would give a stretch of a staff, and the
// kinds its notes need that its clef does not take. A line starts on a note
// that needs more than three ledger lines and runs on over the notes and
// short rests after it for as long as it helps more notes than it makes
// harder to read, so that it neither stops and starts with every measure
// nor runs on over a passage that reads better without it. It stops at a
// whole measure of silence, and at a note that would be badly written under
// it. It takes in the notes before and after it that are written outside
// the staff on its side, which would read as a leap beside notes moved an
// octave, as long as each is nearer the line's notes than the note on its
// other side: a line ends at the wider leap, not inside a run that climbs
// away from it. One for fewer than three notes, or one that most of its notes do
// not need, is not drawn: those notes keep their ledger lines.
function linesFor(score: Score, staff: Staff, over: StaffStretch) {
  const moments = momentsOf(score, staff, over)
  const lines: OctaveLine[] = []
  const unsuited = new Set<OctaveLineKind>()
  // The first moment that is under no line yet.
  let free = 0
  let first = 0
  while (first < moments.length) {
    const start = moments[first]
    const octaves = start ? octavesFor(start) : 0
    const kind = KINDS[octaves]
    if (!start || !kind) {
      first += 1
      continue
    }
    const run = suits(start.clef, octaves)
      ? runFrom(moments, first, octaves)
      : undefined
    if (!run) {
      if (!suits(start.clef, octaves)) unsuited.add(kind)
      first += 1
      continue
    }
    let head = first
    let tail = run.last
    // Whether the moment at `index` joins the line from its end at
    // `neighbour`, which still leaves most of the line's notes needing it.
    const joins = (index: number, neighbour: number) => {
      const moment = moments[index]
      const beside = moments[neighbour]
      if (!moment || !beside || run.needing * 2 <= tail - head + 2) return false
      const [earlier, later] =
        index < neighbour ? [moment, beside] : [beside, moment]
      const past = moments[index + index - neighbour]
      return (
        hangs(moment, octaves) &&
        reads(moment, octaves) &&
        suits(moment.clef, octaves) &&
        later.start - earlier.end < moment.measure &&
        (!past || leap(moment, beside, octaves) < leap(moment, past, octaves))
      )
    }
    while (head > free && joins(head - 1, head)) head -= 1
    while (joins(tail + 1, tail)) tail += 1
    const from = moments[head]
    const end = moments[tail]
    if (from && end) {
      const until = Math.min(end.end, moments[tail + 1]?.start ?? Infinity)
      const to = settledTime(staff, timeAt(staff, until))
      lines.push({ kind, from: from.at, to })
    }
    first = tail + 1
    free = first
  }
  return { lines, unsuited: [...unsuited] }
}

// Puts under octave lines the notes of a stretch of a staff, or with none
// of all of it, that are written more than three ledger lines from it. A
// line that is there already is one somebody chose, so it stays as it is
// and only the notes under no line are looked at. Returns the lines it put
// there with the score, and the kinds of line that notes need and get none
// of, because such a line does not go with their clef.
export function fewerLedgerLines(
  score: Score,
  ref: StaffRef,
  stretch?: StaffStretch,
): { score: Score; lines: OctaveLine[]; unsuited: OctaveLineKind[] } {
  const staff = score.parts[ref.part]?.staves[ref.staff]
  if (!staff) throw new RangeError(`No staff ${ref.staff} in part ${ref.part}`)
  const whole = {
    from: { measure: 0, tick: 0 },
    to: { measure: staff.measures.length, tick: 0 },
  }
  const found = withoutOctaveLine(staff, stretch ?? whole).map((free) =>
    linesFor(score, staff, free),
  )
  const lines = found.flatMap((each) => each.lines)
  const unsuited = [...new Set(found.flatMap((each) => each.unsuited))]
  return { score: addOctaveLines(score, ref, lines), lines, unsuited }
}
