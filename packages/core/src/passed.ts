// What was found to check in a measure and passed as right as it is written.

import { produce } from 'immer'
import type { MeasureRef, Score } from './model.ts'

export type Pass = { at: MeasureRef; finding: string }

// The score with each finding passed as right in its measure.
export function passAsRight(score: Score, passes: Pass[]): Score {
  return produce(score, (draft) => {
    for (const { at, finding } of passes) {
      const measure =
        draft.parts[at.part]?.staves[at.staff]?.measures[at.measure]
      if (!measure || measure.passed?.includes(finding)) continue
      measure.passed = [...(measure.passed ?? []), finding]
    }
  })
}

// The score with only the passes kept whose finding is still made. One that
// is made again later, after the measure was changed, is then shown again.
export function dropStalePasses(
  score: Score,
  isFound: (at: MeasureRef, finding: string) => boolean,
): Score {
  const stale = score.parts.flatMap((part, partIndex) =>
    part.staves.flatMap((staff, staffIndex) =>
      staff.measures.flatMap(({ passed }, measure) => {
        if (!passed) return []
        const at = { part: partIndex, staff: staffIndex, measure }
        const kept = passed.filter((finding) => isFound(at, finding))
        return kept.length === passed.length ? [] : [{ at, kept }]
      }),
    ),
  )
  if (stale.length === 0) return score
  return produce(score, (draft) => {
    for (const { at, kept } of stale) {
      const measure =
        draft.parts[at.part]?.staves[at.staff]?.measures[at.measure]
      if (!measure) continue
      if (kept.length > 0) measure.passed = kept
      else delete measure.passed
    }
  })
}
