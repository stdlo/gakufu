// Takes the pages of a PDF or of photos into the library: read as one score,
// or handed on to be cut first where several pieces are found on them.

import type { ImportReport } from '@gakufu/core'
import type { DrawnPage } from '@gakufu/reader/draw'
import type { ReadPages, ReadProgress } from '@gakufu/reader/page'
import { linesThatBegin } from '@gakufu/reader/pieces'
import { piecesFrom } from './bookPieces.ts'
import { deleteScore } from './db.ts'
import { loadReaders, NotFetched } from './lazy.ts'
import type { Book } from './openBook.ts'
import { drawChosen, ReadFailed, readInPage } from './pageReader.ts'
import { saveRead } from './readScore.ts'

export type ImportProgress =
  | ReadProgress
  | { kind: 'drawing'; page: number; of: number }

export type Imported =
  | { kind: 'score'; id: string; report: ImportReport }
  // More than one piece was found, and nothing read yet.
  | { kind: 'book'; book: Book }
  // Nothing was made, and why, in words to show.
  | { kind: 'refused'; why: string }

export type HearsOfImport = {
  onProgress: (progress: ImportProgress) => void
  // The pages are being read as one piece, and could be cut into several.
  onWhole: (book: Book) => void
}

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
  { onProgress, onWhole }: HearsOfImport,
): Promise<Imported> {
  const pages = await drawChosen(files, typed, signal, (page, of) =>
    onProgress({ kind: 'drawing', page, of }),
  )
  // A score has its file's name where its pages give no title.
  const name = (files[0]?.name ?? '').replace(/\.[^.]+$/, '')
  const withMusic = pages.filter(({ lines }) => lines.length > 0)
  const begins = linesThatBegin(withMusic)
  const book = { name, pages: withMusic, pieces: piecesFrom(begins) }
  if (book.pieces.length > 1) return { kind: 'book', book }
  if (begins.length > 1) onWhole(book)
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
  hears: HearsOfImport,
): Promise<Imported> {
  try {
    return await takeIn(files, typed, signal, hears)
  } catch (error) {
    const why =
      error instanceof ReadFailed || error instanceof NotFetched
        ? error.message
        : `What was read couldn’t be made a score. ${String(error)}`
    return { kind: 'refused', why }
  }
}
