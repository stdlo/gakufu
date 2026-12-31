// A score made of what homr read, laid beside the pages it was read from.

import { unevenMeasures, type ImportReportItem, type Score } from '@gakufu/core'
import type { Layout } from '@gakufu/omr-client'
import { layoutOf, measuresIn, withPageStarts } from './layout.ts'
import type { ReadPages } from './page.ts'
import { tiedToPages, withUnsureOfPages } from './pages.ts'
import { placeWords } from './words.ts'

type Tied = {
  // With each measure tied to its place on the pages, and those marked that
  // the reading is in doubt of.
  score: Score
  // The same with neither, for a score that is kept without its pages.
  unmarked: Score
  layout: Layout
  // What of the pages' words found no place.
  items: ImportReportItem[]
}

// Gives the score the words its pages hold, and says where on the pages each
// measure is, or gives nothing where the two can't be matched. One that
// `isNamed` keeps its title and its composer. `doubted` is the measures, from 0,
// that something besides homr itself puts in doubt.
export function tieToPages(
  score: Score,
  pages: ReadPages['pages'],
  { isNamed, doubted = [] }: { isNamed: boolean; doubted?: Iterable<number> },
): Tied | undefined {
  if (measuresIn(pages) !== score.measures.length) return undefined
  const layout = layoutOf(
    pages,
    new Set([...unevenMeasures(score), ...doubted]),
  )
  const placed = placeWords(withPageStarts(score, pages), pages, layout)
  const unmarked = isNamed
    ? {
        ...placed.score,
        title: score.title,
        ...(score.composer && { composer: score.composer }),
      }
    : placed.score
  return {
    score: withUnsureOfPages(tiedToPages(unmarked), layout),
    unmarked,
    layout,
    items: placed.items,
  }
}
