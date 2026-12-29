// The measures left unsure: those a take wrote a note into that was heard
// with little confidence, and those an import from text added as a guess. A
// measure stays unsure until its notes are changed or written anew, or it is
// passed as right.

import { produce, type Draft } from 'immer'
import { hashOf } from '../hash.ts'
import type { MeasureRef, Score, StaffMeasure, UnsureFrom } from '../model.ts'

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
  return hashOf(text)
}

function isUnsure(measure: StaffMeasure): boolean {
  // Few measures are marked, and only theirs is worked out.
  return (
    measure.unsureOf !== undefined && measure.unsureOf === fingerprint(measure)
  )
}

// The score with these measures marked unsure, as their notes are now, and
// with what left them so.
export function markUnsure(
  score: Score,
  measures: MeasureRef[],
  from: UnsureFrom,
): Score {
  return produce(score, (draft) => {
    for (const { part, staff, measure } of measures) {
      const marked = draft.parts[part]?.staves[staff]?.measures[measure]
      if (!marked) continue
      marked.unsureOf = fingerprint(marked)
      marked.unsureFrom = from
    }
  })
}

function unmark(measure: Draft<StaffMeasure> | undefined): void {
  delete measure?.unsureOf
  delete measure?.unsureFrom
}

// The score with these measures no longer marked, as they are written anew
// or passed as right.
export function clearUnsure(score: Score, measures: MeasureRef[]): Score {
  return produce(score, (draft) => {
    for (const { part, staff, measure } of measures) {
      unmark(draft.parts[part]?.staves[staff]?.measures[measure])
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

// What left a measure unsure, for one that still is: 'unknown' in a score
// from before that was kept.
export function unsureFrom(
  measure: StaffMeasure,
): UnsureFrom | 'unknown' | undefined {
  return isUnsure(measure) ? (measure.unsureFrom ?? 'unknown') : undefined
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
      for (const staff of part.staves) unmark(staff.measures[measure])
    }
  })
}
