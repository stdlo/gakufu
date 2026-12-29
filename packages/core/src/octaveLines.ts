// Octave lines: 8va, 8vb, 15ma, and 15mb over a stretch of a staff. The
// score holds every note where it sounds, so a line changes only how the
// notes under it are written.

import { produce } from 'immer'
import type { StaffRef } from './marksRemoved.ts'
import type {
  OctaveLine,
  OctaveLineKind,
  Score,
  Side,
  Staff,
  StaffMeasure,
  StaffTime,
} from './model.ts'
import { eventStarts, voiceTicks } from './ticks.ts'

// How many octaves above where it is written a note under a line sounds.
export const OCTAVES_ABOVE_WRITTEN: Record<OctaveLineKind, number> = {
  '8va': 1,
  '8vb': -1,
  '15ma': 2,
  '15mb': -2,
}

// A line is drawn over notes that sound higher than they are written, and
// under those that sound lower.
export function octaveLineSide(kind: OctaveLineKind): Side {
  return OCTAVES_ABOVE_WRITTEN[kind] > 0 ? 'above' : 'below'
}

export type { StaffRef }

// A stretch of a staff, from one moment up to another.
export type StaffStretch = { from: StaffTime; to: StaffTime }

export function isEarlier(a: StaffTime, b: StaffTime): boolean {
  return a.measure === b.measure ? a.tick < b.tick : a.measure < b.measure
}

function isSame(a: StaffTime, b: StaffTime): boolean {
  return a.measure === b.measure && a.tick === b.tick
}

function staffAt(score: Score, ref: StaffRef): Staff {
  const staff = score.parts[ref.part]?.staves[ref.staff]
  if (!staff) throw new RangeError(`No staff ${ref.staff} in part ${ref.part}`)
  return staff
}

// The line that a note which starts at a moment of a staff is under.
export function octaveLineAt(
  staff: Staff,
  at: StaffTime,
): OctaveLine | undefined {
  return staff.octaveLines?.find(
    ({ from, to }) => !isEarlier(at, from) && isEarlier(at, to),
  )
}

// How many octaves above where it is written a note that starts at a
// moment of a staff sounds: none where no line is.
export function octavesAboveWritten(staff: Staff, at: StaffTime): number {
  const line = octaveLineAt(staff, at)
  return line ? OCTAVES_ABOVE_WRITTEN[line.kind] : 0
}

// A line's part in one measure, from one tick up to another, which is
// infinite where the line reaches the barline, whether it comes from the
// measure before, and whether it goes on into the next.
type Under = {
  kind: OctaveLineKind
  from: number
  to: number
  isOpen: boolean
  goesOn: boolean
}

function underIn(lines: OctaveLine[], measure: number): Under[] {
  const next = { measure: measure + 1, tick: 0 }
  return lines
    .filter(
      ({ from, to }) =>
        from.measure <= measure &&
        (to.measure > measure || (to.measure === measure && to.tick > 0)),
    )
    .map(({ kind, from, to }) => ({
      kind,
      from: from.measure === measure ? from.tick : 0,
      to: to.measure === measure ? to.tick : Infinity,
      isOpen: from.measure < measure,
      goesOn: isEarlier(next, to),
    }))
}

// What decides how a measure is written and drawn under a staff's octave
// lines, as text: the same text is the same drawing. A line that ends at
// the measure's barline has its hook there and one that goes on has none,
// so the text says which.
export function octaveLinesKey(staff: Staff, measure: number): string {
  if (!staff.octaveLines) return ''
  return underIn(staff.octaveLines, measure)
    .map(
      ({ kind, from, to, isOpen, goesOn }) =>
        `${kind} ${isOpen} ${from} ${to} ${goesOn}`,
    )
    .join()
}

// Each measure as it was last written, and under which lines, so that a
// measure nobody changed is the same object every time it is asked for.
const written = new WeakMap<
  StaffMeasure,
  { key: string; measure: StaffMeasure }
>()

function writtenMeasure(
  staff: Staff,
  sounding: StaffMeasure,
  index: number,
): StaffMeasure {
  const under = underIn(staff.octaveLines ?? [], index)
  if (under.length === 0) return sounding
  const key = octaveLinesKey(staff, index)
  const kept = written.get(sounding)
  if (kept?.key === key) return kept.measure
  const measure = {
    ...sounding,
    voices: sounding.voices.map((voice) => {
      const starts = eventStarts(voice)
      return {
        events: voice.events.map((event, at) => {
          const start = starts[at] ?? 0
          const line = under.find(({ from, to }) => start >= from && start < to)
          if (!line || event.notes.length === 0) return event
          const octaves = OCTAVES_ABOVE_WRITTEN[line.kind]
          return {
            ...event,
            notes: event.notes.map((note) => ({
              ...note,
              octave: note.octave - octaves,
            })),
          }
        }),
      }
    }),
  }
  written.set(sounding, { key, measure })
  return measure
}

const writtenStaves = new WeakMap<Staff, StaffMeasure[]>()

// A staff's measures as they are written: the notes under an octave line an
// octave or two from where they sound, and every other measure as it is.
export function writtenMeasures(staff: Staff): StaffMeasure[] {
  if (!staff.octaveLines?.length) return staff.measures
  const kept = writtenStaves.get(staff)
  if (kept) return kept
  const measures = staff.measures.map((measure, index) =>
    writtenMeasure(staff, measure, index),
  )
  writtenStaves.set(staff, measures)
  return measures
}

// How long a staff's measure is, by its longest voice.
function measureLength(staff: Staff, measure: number): number {
  return Math.max(0, ...(staff.measures[measure]?.voices ?? []).map(voiceTicks))
}

// The end of a measure is the start of the next, and is written as that, so
// that two lines that meet at a barline say the same moment. The end of the
// last measure is the start of one the staff has not got yet, so that a
// line which ends there still ends there when a measure is added.
export function settledTime(staff: Staff, time: StaffTime): StaffTime {
  return time.tick > 0 && time.tick >= measureLength(staff, time.measure)
    ? { measure: time.measure + 1, tick: 0 }
    : time
}

// What is left of a line outside a stretch.
function outside(line: OctaveLine, { from, to }: StaffStretch): OctaveLine[] {
  if (!isEarlier(line.from, to) || !isEarlier(from, line.to)) return [line]
  return [
    ...(isEarlier(line.from, from) ? [{ ...line, to: from }] : []),
    ...(isEarlier(to, line.to) ? [{ ...line, from: to }] : []),
  ]
}

// Lines in their order, two of a kind that meet made one.
function joined(lines: OctaveLine[]): OctaveLine[] {
  const inOrder = lines.toSorted((a, b) => (isEarlier(a.from, b.from) ? -1 : 1))
  const whole: OctaveLine[] = []
  for (const line of inOrder) {
    const last = whole.at(-1)
    if (last && last.kind === line.kind && isSame(last.to, line.from)) {
      whole[whole.length - 1] = { ...last, to: line.to }
    } else {
      whole.push(line)
    }
  }
  return whole
}

function isSameLine(a: OctaveLine, b: OctaveLine | undefined): boolean {
  return (
    b !== undefined &&
    a.kind === b.kind &&
    isSame(a.from, b.from) &&
    isSame(a.to, b.to)
  )
}

// The score with a staff's lines, or the score itself when those are the
// lines the staff has, so that a change that changed nothing is seen as one.
function withLines(score: Score, ref: StaffRef, lines: OctaveLine[]): Score {
  const old = staffAt(score, ref).octaveLines ?? []
  const isAsBefore =
    old.length === lines.length &&
    lines.every((line, index) => isSameLine(line, old[index]))
  if (isAsBefore) return score
  return produce(score, (draft) => {
    const staff = staffAt(draft, ref)
    if (lines.length > 0) staff.octaveLines = lines
    else delete staff.octaveLines
  })
}

// Whether lines are what a staff of so many measures can hold: each from a
// moment of the staff up to a later one, which is at the latest the end of
// its last measure, in order, and no two over the same moment.
export function areOctaveLines(lines: OctaveLine[], measures: number): boolean {
  return lines.every(({ from, to }, index) => {
    const before = lines[index - 1]
    return (
      from.measure < measures &&
      (to.measure < measures || (to.measure === measures && to.tick === 0)) &&
      isEarlier(from, to) &&
      (!before || !isEarlier(from, before.to))
    )
  })
}

// Puts an octave line of a kind over a stretch of a staff, in place of
// whatever part of another line was there. A stretch that is already under
// a line of that kind comes out from under it instead: the whole line goes
// when the stretch is all of it.
export function toggleOctaveLine(
  score: Score,
  ref: StaffRef,
  stretch: StaffStretch,
  kind: OctaveLineKind,
): Score {
  const staff = staffAt(score, ref)
  const over = { from: stretch.from, to: settledTime(staff, stretch.to) }
  if (!isEarlier(over.from, over.to)) return score
  const lines = staff.octaveLines ?? []
  const isUnder = lines.some(
    (line) =>
      line.kind === kind &&
      !isEarlier(over.from, line.from) &&
      !isEarlier(line.to, over.to),
  )
  const left = lines.flatMap((line) => outside(line, over))
  return withLines(
    score,
    ref,
    isUnder ? left : joined([...left, { kind, ...over }]),
  )
}

// The stretches of a staff inside a stretch that are under no line.
export function withoutOctaveLine(
  staff: Staff,
  stretch: StaffStretch,
): StaffStretch[] {
  const free: StaffStretch[] = []
  let from = stretch.from
  for (const line of staff.octaveLines ?? []) {
    if (!isEarlier(line.from, stretch.to) || !isEarlier(from, line.to)) continue
    if (isEarlier(from, line.from)) free.push({ from, to: line.from })
    from = line.to
  }
  if (isEarlier(from, stretch.to)) free.push({ from, to: stretch.to })
  return free
}

// Adds octave lines to a staff where it has none.
export function addOctaveLines(
  score: Score,
  ref: StaffRef,
  lines: OctaveLine[],
): Score {
  const staff = staffAt(score, ref)
  const put = lines.map((line) => ({
    ...line,
    to: settledTime(staff, line.to),
  }))
  return withLines(score, ref, joined([...(staff.octaveLines ?? []), ...put]))
}

// A staff's lines once `count` empty measures are put in before measure
// `at`. A line that starts there or later moves on with its notes, and one
// that runs across the place still runs from the same note to the same
// note, over the new measures too.
export function octaveLinesWithMeasures(
  lines: OctaveLine[],
  at: number,
  count: number,
): OctaveLine[] {
  const later = (time: StaffTime) => ({
    ...time,
    measure: time.measure + count,
  })
  return lines.map((line) => ({
    kind: line.kind,
    from: line.from.measure >= at ? later(line.from) : line.from,
    to:
      line.to.measure > at || (line.to.measure === at && line.to.tick > 0)
        ? later(line.to)
        : line.to,
  }))
}

// A staff's lines once `count` measures from measure `from` on are gone. A
// line keeps what it had outside those measures, and one that was wholly
// inside them goes with them.
export function octaveLinesWithoutMeasures(
  lines: OctaveLine[],
  from: number,
  count: number,
): OctaveLine[] {
  const moved = (time: StaffTime): StaffTime => {
    if (time.measure < from) return time
    return time.measure >= from + count
      ? { ...time, measure: time.measure - count }
      : { measure: from, tick: 0 }
  }
  return lines
    .map((line) => ({
      kind: line.kind,
      from: moved(line.from),
      to: moved(line.to),
    }))
    .filter(({ from: start, to }) => isEarlier(start, to))
}

// When each note of a staff's measure starts and ends, in either voice.
function noteSpans(staff: Staff, measure: number) {
  return (staff.measures[measure]?.voices ?? []).flatMap((voice) => {
    const starts = eventStarts(voice)
    return voice.events.flatMap((event, at) =>
      event.notes.length > 0
        ? [{ start: starts[at] ?? 0, end: starts[at + 1] ?? 0 }]
        : [],
    )
  })
}

// A line as the notes under it leave it: from where the first of them
// starts to where the last of them ends, or to the note of the other voice
// that starts outside the line before that. A line no note starts under is
// no line.
export function octaveLineOverNotes(
  staff: Staff,
  line: OctaveLine,
): OctaveLine | undefined {
  const isUnder = (measure: number, tick: number) => {
    const time = { measure, tick }
    return !isEarlier(time, line.from) && isEarlier(time, line.to)
  }
  const lastMeasure = Math.min(line.to.measure, staff.measures.length - 1)
  let from: StaffTime | undefined
  for (let at = line.from.measure; at <= lastMeasure && !from; at += 1) {
    const starts = noteSpans(staff, at)
      .map(({ start }) => start)
      .filter((start) => isUnder(at, start))
    if (starts.length > 0) from = { measure: at, tick: Math.min(...starts) }
  }
  if (!from) return undefined
  for (let at = lastMeasure; at >= from.measure; at -= 1) {
    const spans = noteSpans(staff, at)
    const under = spans.filter(({ start }) => isUnder(at, start))
    if (under.length === 0) continue
    const last = Math.max(...under.map(({ start }) => start))
    const end = Math.max(
      ...under.filter(({ start }) => start === last).map((span) => span.end),
    )
    const tick = Math.min(
      end,
      ...spans.filter(({ start }) => start > last).map(({ start }) => start),
    )
    const to = settledTime(staff, { measure: at, tick })
    return { kind: line.kind, from, to }
  }
  return undefined
}

// The score with every octave line held to the notes it is over, and how
// many lines went because no note was left under them. Any edit can take
// the notes from under a line or change where a measure ends, so this is
// done once, to the score an edit or an import leaves, and not in each.
export function settleOctaveLines(score: Score): {
  score: Score
  removed: number
} {
  let settled = score
  let removed = 0
  score.parts.forEach((part, partIndex) => {
    part.staves.forEach((staff, staffIndex) => {
      if (!staff.octaveLines) return
      const lines = staff.octaveLines.flatMap(
        (line) => octaveLineOverNotes(staff, line) ?? [],
      )
      removed += staff.octaveLines.length - lines.length
      settled = withLines(
        settled,
        { part: partIndex, staff: staffIndex },
        lines,
      )
    })
  })
  return { score: settled, removed }
}
