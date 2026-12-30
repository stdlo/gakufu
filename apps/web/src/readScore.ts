// What was read from pages, made a score and saved.

import {
  nameThatFits,
  unevenMeasures,
  type ImportReport,
  type ImportReportItem,
  type Score,
} from '@gakufu/core'
import { layoutOf, measuresIn } from '@gakufu/reader/layout'
import type { ReadPages } from '@gakufu/reader/page'
import { placeWords } from '@gakufu/reader/words'
import { newId, saveScore, saveSource } from './db.ts'
import { loadReaders } from './lazy.ts'
import { tiedToPages, withUnsureOfPages } from './pages.ts'

const NOT_MATCHED = 'Pages and their words: measures couldn’t be matched'
const NO_ROOM = 'Pages: the browser had no room to keep them'

function left(what: string): ImportReportItem {
  return { what, outcome: 'dropped', count: 1, firstMeasure: 0 }
}

// Saves a score that was read, with the words its pages hold and with the
// pages beside it, when each of its measures has its place on them. Gives
// what to add to the import report.
async function saveWithPages(
  score: Score,
  pages: ReadPages['pages'],
  isNamed: boolean,
): Promise<ImportReportItem[]> {
  if (measuresIn(pages) !== score.measures.length) {
    await saveScore(score)
    return [left(NOT_MATCHED)]
  }
  const layout = layoutOf(pages, new Set(unevenMeasures(score)))
  const placed = placeWords(score, pages, layout)
  const worded = isNamed
    ? { ...placed.score, title: score.title }
    : placed.score
  try {
    // The pages first: they are what may not fit in the browser's storage.
    await saveSource({
      id: score.id,
      pages: pages.map((page) => page.picture),
      layout,
    })
  } catch {
    await saveScore(worded)
    return [...placed.items, left(NO_ROOM)]
  }
  await saveScore(withUnsureOfPages(tiedToPages(worded), layout))
  return placed.items
}

// Makes a score of what was read and saves it. It has the title given where
// its pages hold none, or in any case where whoever asked for it `isNamed` it.
export async function saveRead(
  { musicXml, pages }: ReadPages,
  { title, isNamed }: { title: string; isNamed: boolean },
): Promise<{ id: string; report: ImportReport }> {
  const { importMusicXml } = await loadReaders()
  const { score, report } = importMusicXml(musicXml, newId())
  const named = { ...score, title: nameThatFits('title', title) }
  const more = await saveWithPages(named, pages, isNamed)
  return { id: score.id, report: { items: [...report.items, ...more] } }
}
