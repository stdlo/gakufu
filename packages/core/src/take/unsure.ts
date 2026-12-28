// The measures left unsure: those a take wrote a note into that was heard
// with little confidence, and those an import from text added as a guess. A
// measure stays unsure until its notes are changed or written anew, or it is
// passed as right.

import { produce, type Draft } from 'immer'
import type { MeasureRef, Score, StaffMeasure } from '../model.ts'

// A number that stands for a measure's notes: the same for the same
// pitches and lengths, whatever else is written with them, and all but
// surely another once any of those is changed. A rest under a chord name has
// that for its notes.
function fingerprint({ voices }: StaffMeasure): number {
  const text = JSON.stringify(
    voices.map(({ events }) =>
      events.map(({ duration: { base, dots, tuplet }, notes, chordSymbol }) => [
        [base, dots, tuplet?.actual, tuplet?.normal],
        notes.length === 0 && chordSymbol
          ? chordSymbol
          : notes.map(({ step, alter, octave }) => [step, alter, octave]),
      ]),
    ),
  )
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

// The score with these measures no longer marked, as they are written anew.
export function clearUnsure(score: Score, measures: MeasureRef[]): Score {
  return produce(score, (draft) => {
    for (const { part, staff, measure } of measures) {
      delete draft.parts[part]?.staves[staff]?.measures[measure]?.unsureOf
    }
  })
}

// Moves the notes of a measure that is being changed, all by one interval.
// That checks none of them, so one that was unsure still is.
export function moveUnchecked(
  measure: Draft<StaffMeasure>,
  move: () => void,
): void {
  const wasUnsure = isUnsure(measure)
  move()
  if (wasUnsure) measure.unsureOf = fingerprint(measure)
}

// Every staff's measure that is as asked, in the order of the score.
function measuresThat(
  score: Score,
  isAsked: (measure: StaffMeasure) => boolean,
): MeasureRef[] {
  return score.measures.flatMap((_, measure) =>
    score.parts.flatMap((part, partIndex) =>
      part.staves.flatMap((staff, staffIndex) => {
        const held = staff.measures[measure]
        return held && isAsked(held)
          ? [{ part: partIndex, staff: staffIndex, measure }]
          : []
      }),
    ),
  )
}

// Every measure that is unsure.
export function unsureOfTakes(score: Score): MeasureRef[] {
  return measuresThat(score, isUnsure)
}

// The score without the marks of measures whose notes have been changed.
export function dropStaleMarks(score: Score): Score {
  const stale = measuresThat(
    score,
    (measure) => measure.unsureOf !== undefined && !isUnsure(measure),
  )
  return clearUnsure(score, stale)
}

// The score with one measure passed as right, on every staff.
export function passUnsure(score: Score, measure: number): Score {
  return produce(score, (draft) => {
    for (const part of draft.parts) {
      for (const staff of part.staves) delete staff.measures[measure]?.unsureOf
    }
  })
}
