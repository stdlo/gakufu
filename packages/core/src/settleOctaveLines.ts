// Octave lines held to the notes they are over, as an edit or an import
// leaves them.

import type { OctaveLine, Score, Staff, StaffTime } from './model.ts'
import {
  isEarlier,
  joined,
  overTies,
  settledTime,
  withLines,
} from './octaveLines.ts'
import { eventStarts } from './ticks.ts'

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
// that starts outside the line before that, with both notes of every tie
// under it. A line no note starts under is no line.
export function octaveLineOverNotes(
  staff: Staff,
  line: OctaveLine,
): OctaveLine | undefined {
  const over = overTies(staff, line)
  const isUnder = (measure: number, tick: number) => {
    const time = { measure, tick }
    return !isEarlier(time, over.from) && isEarlier(time, over.to)
  }
  const lastMeasure = Math.min(over.to.measure, staff.measures.length - 1)
  let from: StaffTime | undefined
  for (let at = over.from.measure; at <= lastMeasure && !from; at += 1) {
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

// Lines of one staff in their order, none over another's notes. A tie from
// the last note under one line to the first under the next has put both
// notes under both lines: they go to the later line, and a line with nothing
// else goes.
export function octaveLinesApart(lines: OctaveLine[]): OctaveLine[] {
  const inOrder = lines.toSorted((a, b) => {
    if (isEarlier(a.from, b.from)) return -1
    if (isEarlier(b.from, a.from)) return 1
    return isEarlier(a.to, b.to) ? -1 : 1
  })
  return joined(
    inOrder.flatMap((line, index) => {
      const next = inOrder[index + 1]
      const to = next && isEarlier(next.from, line.to) ? next.from : line.to
      return isEarlier(line.from, to) ? [{ ...line, to }] : []
    }),
  )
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
      const lines = octaveLinesApart(
        staff.octaveLines.flatMap(
          (line) => octaveLineOverNotes(staff, line) ?? [],
        ),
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
