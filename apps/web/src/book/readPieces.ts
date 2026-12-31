// Reads pieces of a book into notes, each a score of its own.

import type { ImportReport } from '@gakufu/core'
import type { Book, Part } from '@gakufu/pages'
import type { PagePicture } from '@gakufu/reader/pdfPage'
import type { ReadPages, ReadProgress } from '@gakufu/reader/page'
import { keepReport } from '../keepReport.ts'
import { loadReaders } from '../lazy.ts'
import { ReadFailed, readInPage } from '../pageReader.ts'
import { saveRead } from '../readScore.ts'
import { inTurn } from './cutting.ts'
import { PagesWorker } from './drawing.ts'

// A piece to be read, by its parts of the pages.
export type Asked = { title: string; composer?: string; parts: Part[] }

// A score that was made of a piece, and what its import left out.
export type Made = { id: string; report: ImportReport }

// What is told of a reading, each piece by its number from 0.
export type HearsOfPieces = {
  onProgress: (progress: ReadProgress) => void
  // A score is stored. What this stores beside it, it is waited for, and is
  // stored too before the piece counts as read.
  onMade: (piece: number, made: Made) => Promise<void> | void
  onUnread: (piece: number, why: string) => void
}

const NOT_STORED = 'The browser couldn’t store it. Make room, then “Read”.'
const NOT_MADE = 'What was read couldn’t be made a score.'

// The pieces' parts of the pages as pages of their own, as the book shows them.
// The worker that makes them is ended, so that the reader has its memory.
async function picturesOf(
  pieces: Asked[],
  book: Book,
  signal: AbortSignal,
): Promise<PagePicture[][]> {
  const worker = new PagesWorker()
  try {
    const pictures: PagePicture[][] = []
    for (const { parts } of pieces) {
      const ofPiece: PagePicture[] = []
      for (const { page: index, top, bottom } of parts) {
        const page = book.pages[index]
        if (!page) continue
        const { width, asItWas = false } = page
        const box = { left: 0, right: width, top, bottom }
        const drawing = { page, box, width, height: bottom - top, asItWas }
        ofPiece.push(await worker.picture(book, drawing, signal))
      }
      pictures.push(ofPiece)
    }
    return pictures
  } finally {
    worker.end()
  }
}

// Whether something was not done because the browser refused to store it.
function isRefusal(error: unknown): boolean {
  return !(error instanceof Error) || error instanceof DOMException
}

// Reads the pieces one after another and saves each as soon as it is read, so
// that what stops the reading leaves those before it. `oneStaffPart` is what
// plays the parts of one staff, by its name in MusicXML, where that was asked.
// It ends, with a `ReadFailed`, once the browser has no room for a score, since
// it would have none for the rest. It fails with a `ReadFailed` or a
// `NotFetched` too where nothing can be read, and once the signal is aborted
// never settles, or fails with its reason.
export async function readPieces(
  book: Book,
  pieces: Asked[],
  oneStaffPart: string | undefined,
  signal: AbortSignal,
  { onProgress, onMade, onUnread }: HearsOfPieces,
): Promise<void> {
  // Before the pages, which take long to read.
  await loadReaders()
  signal.throwIfAborted()
  const ended = new AbortController()
  const end = () => ended.abort(signal.reason)
  signal.addEventListener('abort', end)
  const full = Promise.withResolvers<never>()
  let isFull = false

  async function save(index: number, read: ReadPages) {
    const piece = pieces[index]
    if (!piece || isFull) return
    const { title, composer } = piece
    try {
      const made = await saveRead(read, { title, composer, isNamed: true })
      // A score whose report can't be stored is there all the same.
      await keepReport(made.id, made.report).catch(() => undefined)
      await onMade(index, made)
    } catch (error) {
      if (!isRefusal(error)) return onUnread(index, NOT_MADE)
      isFull = true
      full.reject(new ReadFailed(NOT_STORED))
      ended.abort()
    }
  }

  let saved = Promise.resolve()
  const reading = readInPage(
    pieces.length,
    (some) =>
      picturesOf(
        some.flatMap((piece) => pieces[piece] ?? []),
        book,
        ended.signal,
      ),
    oneStaffPart,
    ended.signal,
    {
      onProgress,
      onRead: (piece, read) => {
        saved = inTurn(() => save(piece, read))
      },
      onUnread,
    },
  )
  try {
    await Promise.race([reading.then(() => saved), full.promise])
  } finally {
    signal.removeEventListener('abort', end)
  }
}
