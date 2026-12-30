// What was read from pages, made a score and saved.

import {
  textThatFits,
  unevenMeasures,
  type ImportReport,
  type ImportReportItem,
  type Score,
} from '@gakufu/core'
import { layoutOf, measuresIn, withPageStarts } from '@gakufu/reader/layout'
import type { ReadPages } from '@gakufu/reader/page'
import { placeWords } from '@gakufu/reader/words'
import { deleteSource, newId, saveScore, saveSource } from './db.ts'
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
  const placed = placeWords(withPageStarts(score, pages), pages, layout)
  const worded = isNamed
    ? {
        ...placed.score,
        title: score.title,
        ...(score.composer && { composer: score.composer }),
      }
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
  try {
    await saveScore(withUnsureOfPages(tiedToPages(worded), layout))
  } catch (error) {
    await deleteSource(score.id)
    throw error
  }
  return placed.items
}

// What a score that was read is called where its pages hold no title, or in any
// case where whoever asked for it `isNamed` it, and who is known to have
// written it.
type Called = { title: string; composer?: string | undefined; isNamed: boolean }

// Makes a score of what was read and saves it.
export async function saveRead(
  { musicXml, pages }: ReadPages,
  { title, composer, isNamed }: Called,
): Promise<{ id: string; report: ImportReport }> {
  const { importMusicXml } = await loadReaders()
  const { score, report } = importMusicXml(musicXml, newId())
  const named = {
    ...score,
    title: textThatFits('title', title),
    ...(composer && { composer }),
  }
  const more = await saveWithPages(named, pages, isNamed)
  return { id: score.id, report: { items: [...report.items, ...more] } }
}
