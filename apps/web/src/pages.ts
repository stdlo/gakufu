// A score just read from pages: each measure tied to its place on them, and
// the measures the engine was unsure of marked to check.

import { markUnsure, type Score } from '@gakufu/core'
import { UNSURE, type Layout } from '@gakufu/omr-client'

// The score with each measure tied to its place on the pages, which it
// keeps when measures are added or removed around it.
export function tiedToPages(score: Score): Score {
  return {
    ...score,
    measures: score.measures.map((meta, index) => ({
      ...meta,
      recognized: index,
    })),
  }
}

// The score with the measures marked unsure that the engine read with
// little confidence, on every staff, but for the recognized measures that
// were already passed as right. A pickup the score starts with is among
// them: a first measure read as short may be one the engine left notes out
// of.
export function withUnsureOfPages(
  score: Score,
  layout: Layout,
  passed: number[] = [],
): Score {
  const unsure = new Set(
    layout.pages
      .flatMap((page) => page.measures)
      .filter(
        ({ confidence, measure }) =>
          confidence !== undefined &&
          confidence <= UNSURE &&
          !passed.includes(measure),
      )
      .map((box) => box.measure),
  )
  if (score.measures[0]?.pickup && !passed.includes(0)) unsure.add(0)
  const measures = score.measures.flatMap((meta, measure) =>
    meta.recognized !== undefined && unsure.has(meta.recognized)
      ? score.parts.flatMap((part, partIndex) =>
          part.staves.map((_, staff) => ({ part: partIndex, staff, measure })),
        )
      : [],
  )
  return measures.length > 0 ? markUnsure(score, measures, 'page') : score
}
