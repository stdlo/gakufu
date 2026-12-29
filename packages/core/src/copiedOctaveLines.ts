// The octave lines of a copied passage, which go with it where it is pasted.

import type { OctaveLineKind, Score, Staff, StaffTime } from './model.ts'
import {
  isEarlier,
  measureLength,
  putOctaveLine,
  type StaffRef,
  type StaffStretch,
} from './octaveLines.ts'
import { octaveLineOverNotes } from './settleOctaveLines.ts'

// A line over part of a copied passage: where it starts and ends, in ticks
// from the start of the passage.
export type CopiedOctaveLine = {
  kind: OctaveLineKind
  from: number
  to: number
}

function ticksBetween(staff: Staff, from: StaffTime, to: StaffTime): number {
  let ticks = to.tick - from.tick
  for (let measure = from.measure; measure < to.measure; measure += 1) {
    ticks += measureLength(staff, measure)
  }
  return ticks
}

function timeAfter(staff: Staff, from: StaffTime, ticks: number): StaffTime {
  let { measure } = from
  let tick = from.tick + ticks
  while (measure < staff.measures.length) {
    const length = measureLength(staff, measure)
    if (tick < length) return { measure, tick }
    tick -= length
    measure += 1
  }
  return { measure, tick: 0 }
}

// The lines over a stretch of a staff as copying takes them, each cut to
// what of it is in the stretch.
export function copiedOctaveLines(
  staff: Staff,
  stretch: StaffStretch,
): CopiedOctaveLine[] {
  return (staff.octaveLines ?? []).flatMap(({ kind, from, to }) => {
    const start = isEarlier(from, stretch.from) ? stretch.from : from
    const end = isEarlier(stretch.to, to) ? stretch.to : to
    if (!isEarlier(start, end)) return []
    return {
      kind,
      from: ticksBetween(staff, stretch.from, start),
      to: ticksBetween(staff, stretch.from, end),
    }
  })
}

// The score with the lines of a copied passage over it where it was written,
// from a time of a staff on: each over the notes it has there, in place of
// whatever part of another line was over them.
export function withCopiedOctaveLines(
  score: Score,
  ref: StaffRef,
  at: StaffTime,
  copied: CopiedOctaveLine[],
): Score {
  return copied.reduce((before, { kind, from, to }) => {
    const staff = before.parts[ref.part]?.staves[ref.staff]
    const line =
      staff &&
      octaveLineOverNotes(staff, {
        kind,
        from: timeAfter(staff, at, from),
        to: timeAfter(staff, at, to),
      })
    return line ? putOctaveLine(before, ref, line) : before
  }, score)
}
