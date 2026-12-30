// Takes the pages of a PDF or of photos into the library: read as one score,
// or taken as a book that is cut first where several pieces are found on them.

import type { ImportReport } from '@gakufu/core'
import type { DrawnPage } from '@gakufu/reader/draw'
import type { ReadPages, ReadProgress } from '@gakufu/reader/page'
import { linesThatBegin } from '@gakufu/pages'
import { PagesFailed } from './book/drawing.ts'
import { takeBook } from './book/takeBook.ts'
import { deleteScore } from './db.ts'
import { loadReaders, NotFetched } from './lazy.ts'
import { drawChosen, ReadFailed, readInPage } from './pageReader.ts'
import { saveRead } from './readScore.ts'

export type ImportProgress =
  | ReadProgress
  // The pages are looked at for the pieces on them.
  | { kind: 'drawing'; page: number; of: number }
  // They are taken as a book to be cut.
  | { kind: 'taking'; page: number; of: number }

export type Imported =
  | { kind: 'score'; id: string; report: ImportReport }
  // The pages are to be cut into pieces first, and are stored as this book.
  | { kind: 'book'; id: string }
  // Nothing was made, and why, in words to show.
  | { kind: 'refused'; why: string }

export type HearsOfImport = {
  onProgress: (progress: ImportProgress) => void
  // The pages are being read as one piece, and could be cut into several.
  onWhole: () => void
}

// Reads the pages as one piece. Fails with a `ReadFailed`.
async function readWhole(
  pages: DrawnPage[],
  signal: AbortSignal,
  onProgress: (progress: ReadProgress) => void,
): Promise<ReadPages> {
  let whole: ReadPages | undefined
  let problem = ''
  await readInPage(1, async () => [pages], undefined, signal, {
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

// The pages as a book to be cut into its pieces. Fails with a `PagesFailed`.
async function takeToCut(
  files: File[],
  typed: string,
  signal: AbortSignal,
  onProgress: (progress: ImportProgress) => void,
): Promise<Imported> {
  const { id } = await takeBook(files, typed, signal, (page, of) =>
    onProgress({ kind: 'taking', page, of }),
  )
  return { kind: 'book', id }
}

async function takeIn(
  files: File[],
  typed: string,
  signal: AbortSignal,
  { onProgress, onWhole }: HearsOfImport,
): Promise<Imported> {
  const hasSeveral = (pages: DrawnPage[]) =>
    linesThatBegin(pages).filter(Boolean).length > 1
  const onPage = (page: number, of: number) =>
    onProgress({ kind: 'drawing', page, of })
  const pages = await drawChosen(files, typed, signal, onPage, hasSeveral)
  if (hasSeveral(pages)) return takeToCut(files, typed, signal, onProgress)
  if (pages.flatMap(({ lines }) => lines).length > 1) onWhole()
  // Before the pages, which take long to read.
  await loadReaders()
  signal.throwIfAborted()
  const read = await readWhole(pages, signal, onProgress)
  // A score has its file's name where its pages give no title.
  const name = (files[0]?.name ?? '').replace(/\.[^.]+$/, '')
  const saved = await saveRead(read, { title: name, isNamed: false })
  // Cancelled while it was being saved, it is not to be in the library.
  if (signal.aborted) await deleteScore(saved.id)
  return { kind: 'score', ...saved }
}

async function orRefused(taking: Promise<Imported>): Promise<Imported> {
  try {
    return await taking
  } catch (error) {
    const why =
      error instanceof ReadFailed ||
      error instanceof NotFetched ||
      error instanceof PagesFailed
        ? error.message
        : `What was read couldn’t be made a score. ${String(error)}`
    return { kind: 'refused', why }
  }
}

// `typed` is which pages, or nothing for all. Aborted, it may never settle,
// and what it gives is of no use.
export function importPages(
  files: File[],
  typed: string,
  signal: AbortSignal,
  hears: HearsOfImport,
): Promise<Imported> {
  return orRefused(takeIn(files, typed, signal, hears))
}

// The same for pages that are to be cut whatever is found on them.
export function importToCut(
  files: File[],
  typed: string,
  signal: AbortSignal,
  { onProgress }: Pick<HearsOfImport, 'onProgress'>,
): Promise<Imported> {
  return orRefused(takeToCut(files, typed, signal, onProgress))
}
