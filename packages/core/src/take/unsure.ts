// The measures a take left unsure: those it wrote a note into that was
// heard with little confidence. A measure stays unsure until its notes
// are changed or it is passed as right.

import { produce } from 'immer'
import type { MeasureRef, Score, StaffMeasure } from '../model.ts'

// A number that stands for a measure's notes: the same for the same
// notes, and all but surely another once any of them is changed.
function fingerprint({ voices }: StaffMeasure): number {
  const text = JSON.stringify(voices)
  // The FNV-1a hash, in 32 bits.
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193)
  }
  return hash >>> 0
}

function isUnsure(measure: StaffMeasure): boolean {
  // Few measures are marked, and only theirs is worked out.
  return (
    measure.unsureOf !== undefined && measure.unsureOf === fingerprint(measure)
  )
}

// The score with these measures marked unsure, as their notes are now.
export function markUnsure(score: Score, measures: MeasureRef[]): Score {
  return produce(score, (draft) => {
    for (const { part, staff, measure } of measures) {
      const marked = draft.parts[part]?.staves[staff]?.measures[measure]
      if (marked) marked.unsureOf = fingerprint(marked)
    }
  })
}

// Every staff's measure that is unsure, in the order of the score.
export function unsureOfTakes(score: Score): MeasureRef[] {
  return score.measures.flatMap((_, measure) =>
    score.parts.flatMap((part, partIndex) =>
      part.staves.flatMap((staff, staffIndex) => {
        const held = staff.measures[measure]
        return held && isUnsure(held)
          ? [{ part: partIndex, staff: staffIndex, measure }]
          : []
      }),
    ),
  )
}

// The score with one measure passed as right, on every staff.
export function passUnsure(score: Score, measure: number): Score {
  return produce(score, (draft) => {
    for (const part of draft.parts) {
      for (const staff of part.staves) delete staff.measures[measure]?.unsureOf
    }
  })
}
