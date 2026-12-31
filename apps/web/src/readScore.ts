// What was read from pages, made a score and saved.

import {
  measuresWithLostNotes,
  textThatFits,
  type ImportReport,
  type ImportReportItem,
  type Score,
} from '@gakufu/core'
import type { ReadPages } from '@gakufu/reader/page'
import { tieToPages } from '@gakufu/reader/score'
import { deleteSource, newId, saveScore, saveSource } from './db.ts'
import { loadReaders } from './lazy.ts'

const NOT_MATCHED = 'Pages and their words: measures couldn’t be matched'
const NO_ROOM = 'Pages: the browser had no room to keep them'

function left(what: string): ImportReportItem {
  return { what, outcome: 'dropped', count: 1, firstMeasure: 0 }
}

// Saves a score that was read, with the words its pages hold and with the
// pages beside it, when each of its measures has its place on them. `doubted`
// is the measures that something besides the reading puts in doubt. Gives
// what to add to the import report.
async function saveWithPages(
  score: Score,
  pages: ReadPages['pages'],
  isNamed: boolean,
  doubted: number[],
): Promise<ImportReportItem[]> {
  const tied = tieToPages(score, pages, { isNamed, doubted })
  if (!tied) {
    await saveScore(score)
    return [left(NOT_MATCHED)]
  }
  try {
    // The pages first: they are what may not fit in the browser's storage.
    await saveSource({
      id: score.id,
      pages: pages.map((page) => page.picture),
      layout: tied.layout,
    })
  } catch {
    await saveScore(tied.unmarked)
    return [...tied.items, left(NO_ROOM)]
  }
  try {
    await saveScore(tied.score)
  } catch (error) {
    await deleteSource(score.id)
    throw error
  }
  return tied.items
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
  const lost = measuresWithLostNotes(report)
  const more = await saveWithPages(named, pages, isNamed, lost)
  return { id: score.id, report: { items: [...report.items, ...more] } }
}
