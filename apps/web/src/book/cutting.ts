// A book that is being cut into its pieces, stored with the book as it is
// changed, so that it is there again however its page was left.

import { piecesFound, withScore, type Book, type Cutting } from '@gakufu/pages'
import { listScores, newId } from '../db.ts'
import { loadBook } from './books.ts'
import { keepPieces, keepRead, saveCutting } from './changeBooks.ts'

export type OpenBook = {
  book: Book
  // Whether the book is in the library, and its pieces are kept as pages of it.
  // Those of any other are read into notes.
  isKept: boolean
  cutting: Cutting
}

let last: Promise<unknown> = Promise.resolve()

// Stores one thing of a book after another. A book is opened once all of them
// are stored, so a score that a reading was still storing as the book's page
// was left is known of when it is gone back to.
export function inTurn<Result>(store: () => Promise<Result>): Promise<Result> {
  const stored = last.then(store)
  last = stored.catch(() => undefined)
  return stored
}

let newest: Cutting | undefined
// How the book that is open was cut when that was last read or stored here:
// where it is cut otherwise by now, another tab did it.
let known: Cutting | undefined

// Stores how a book is cut now. What was changed again before its turn came is
// passed over.
export function storeCutting(book: string, cutting: Cutting): Promise<void> {
  newest = cutting
  return inTurn(async () => {
    if (newest !== cutting) return
    await saveCutting(book, cutting, known)
    known = cutting
  })
}

// Makes scores of the ticked pieces. The book is then to be opened anew.
export function storePieces(book: string, cutting: Cutting): Promise<void> {
  return inTurn(() => keepPieces(book, cutting, known))
}

// Stores that a score was read of a piece. It is asked for in the turn that the
// score is stored in, and waits for no other.
export async function storeRead(
  book: string,
  read: { piece: string; score: string },
  isInList: boolean,
): Promise<void> {
  await keepRead(book, read, isInList)
  if (!known) return
  const pieces = withScore(known.pieces, read.piece, read.score)
  known = { ...known, pieces }
}

// The cutting without the scores that were deleted since: a piece that is kept
// as pages is then not ticked, and one that was read can be read again.
async function withoutDeleted(
  cutting: Cutting,
  isKept: boolean,
): Promise<Cutting> {
  const there = new Set(
    (await listScores())
      .filter(({ deleted }) => deleted === undefined)
      .map(({ id }) => id),
  )
  const pieces = cutting.pieces.map((piece) => {
    const { score, ...unread } = piece
    if (score === undefined || there.has(score)) return piece
    return isKept ? { ...piece, isTicked: false } : unread
  })
  return { ...cutting, pieces }
}

// Opens a book as it was last cut, or else as its pages show it to be. One that
// is gone gives nothing.
export async function openCutting(id: string): Promise<OpenBook | undefined> {
  await last
  const stored = await loadBook(id)
  if (!stored) return undefined
  const { begun, ...book } = stored
  known = book.cutting
  const isKept = begun === undefined
  const cutting = book.cutting
    ? await withoutDeleted(book.cutting, isKept)
    : { name: book.name, pieces: piecesFound(book.pages, newId) }
  return { book, isKept, cutting }
}
