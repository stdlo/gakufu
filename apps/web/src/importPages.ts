// Takes the pages of a PDF or of photos into the library as a score.

import type { ImportReport } from '@gakufu/core'
import type { DrawnPage } from '@gakufu/reader/draw'
import type { ReadPages, ReadProgress } from '@gakufu/reader/page'
import { deleteScore } from './db.ts'
import { loadReaders, NotFetched } from './lazy.ts'
import { drawChosen, ReadFailed, readInPage } from './pageReader.ts'
import { saveRead } from './readScore.ts'

export type ImportProgress =
  | ReadProgress
  | { kind: 'drawing'; page: number; of: number }

export type Imported =
  | { kind: 'score'; id: string; report: ImportReport }
  // Nothing was made, and why, in words to show.
  | { kind: 'refused'; why: string }

// Reads the pages as one piece. Fails with a `ReadFailed`.
async function readWhole(
  pages: DrawnPage[],
  signal: AbortSignal,
  onProgress: (progress: ReadProgress) => void,
): Promise<ReadPages> {
  let whole: ReadPages | undefined
  let problem = ''
  await readInPage([pages], undefined, signal, {
    onProgress,
    onRead: (_, read) => {
      whole = read
    },
    onUnread: (_, why) => {
      problem = why
    },
  })
  if (!whole) throw new ReadFailed(problem)
  return whole
}

async function takeIn(
  files: File[],
  typed: string,
  signal: AbortSignal,
  onProgress: (progress: ImportProgress) => void,
): Promise<Imported> {
  const pages = await drawChosen(files, typed, signal, (page, of) =>
    onProgress({ kind: 'drawing', page, of }),
  )
  // A score has its file's name where its pages give no title.
  const name = (files[0]?.name ?? '').replace(/\.[^.]+$/, '')
  // Before the pages, which take long to read.
  await loadReaders()
  signal.throwIfAborted()
  const read = await readWhole(pages, signal, onProgress)
  const saved = await saveRead(read, { title: name, isNamed: false })
  // Cancelled while it was being saved, it is not to be in the library.
  if (signal.aborted) await deleteScore(saved.id)
  return { kind: 'score', ...saved }
}

// `typed` is which pages, or nothing for all. Aborted, it may never settle,
// and what it gives is of no use.
export async function importPages(
  files: File[],
  typed: string,
  signal: AbortSignal,
  onProgress: (progress: ImportProgress) => void,
): Promise<Imported> {
  try {
    return await takeIn(files, typed, signal, onProgress)
  } catch (error) {
    const why =
      error instanceof ReadFailed || error instanceof NotFetched
        ? error.message
        : `What was read couldn’t be made a score. ${String(error)}`
    return { kind: 'refused', why }
  }
}
