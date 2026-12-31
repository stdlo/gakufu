// Changes the books in the library and the scores that are pages of them. A
// book's pages are stored once, however many scores are pieces of it, and are
// cleared with the last of these, by `clearDeleted` or `deleteForGood`.

import {
  framed,
  namesIn,
  pagesUnder,
  partsOf,
  partsOfPieces,
  titleIn,
  withScore,
  type Book,
  type BookPage,
  type Cutting,
  type PagesPiece,
} from '@gakufu/pages'
import { textThatFits } from '@gakufu/core'
import {
  BOOK,
  BOOKS,
  deleteBook,
  library,
  LISTS,
  newId,
  PIECE,
  putRecord,
  run,
  standBeside,
  tellOfChange,
  type StoredBook,
} from '../db.ts'
import { askToKeep } from '../keeping.ts'
import type { ScoreList } from '../lists.ts'
import { deletedNow, storedPiece, type StoredPiece } from '../stored.ts'
import { loadPiece } from './books.ts'
import { wholeOf } from './gathering.ts'

// Runs one change in one transaction, and resolves once it is stored. The
// commit is not asked for, since some of what is written waits for a read.
export async function change(
  stores: string[],
  write: (transaction: IDBTransaction) => void,
): Promise<void> {
  const database = await library()
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(stores, 'readwrite')
    write(transaction)
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
  })
}

// Stores a book that is not in the library, so that its pages are cleared if
// it is never kept.
export async function beginBook(book: Book): Promise<void> {
  const begun: StoredBook = { ...book, begun: Date.now() }
  await run(BOOKS, 'readwrite', (store) => store.put(begun))
}

// Keeps a book whose pages were taken, as one score in the library.
export async function keepBook(book: Book, composer: string): Promise<string> {
  const { id, name: title } = book
  const piece = { id: newId(), title, composer, book: id }
  await change([...PIECE, BOOKS], (transaction) => {
    transaction.objectStore(BOOKS).put(book)
    putRecord(transaction, storedPiece(piece, pagesUnder(partsOf(piece, book))))
  })
  tellOfChange()
  // The book is stored whatever the browser answers.
  void askToKeep().catch(() => undefined)
  return piece.id
}

// Drops a book that was not kept, and what was taken of it.
export function dropBook(id: string): Promise<void> {
  return change([...BOOK], (transaction) => deleteBook(transaction, id))
}

// Changes a book as it is stored then, which another tab may have changed, and
// resolves with it.
export async function changeBook(
  id: string,
  made: (book: StoredBook) => StoredBook,
): Promise<StoredBook | undefined> {
  let changed: StoredBook | undefined
  await change([BOOKS], (transaction) => {
    const store = transaction.objectStore(BOOKS)
    const read: IDBRequest<StoredBook | undefined> = store.get(id)
    read.onsuccess = () => {
      if (!read.result) return
      changed = made(read.result)
      store.put(changed)
    }
  })
  return changed
}

// Puts a page that was turned in the place of what it was before, and resolves
// with the book. Each score that has some of the page then has all of it, however
// high it is now. A page that a piece is cut on is not turned, so only one that
// was deleted, and may be put back, had less.
export async function keepTurned(
  id: string,
  index: number,
  page: BookPage,
): Promise<StoredBook | undefined> {
  let changed: StoredBook | undefined
  const whole = { page: index, top: 0, bottom: page.height }
  await change([...PIECE, BOOKS], (transaction) => {
    const books = transaction.objectStore(BOOKS)
    const read: IDBRequest<StoredBook | undefined> = books.get(id)
    const all: IDBRequest<StoredPiece[]> = transaction
      .objectStore('pieces')
      .getAll()
    all.onsuccess = () => {
      if (!read.result) return
      const { pages, from } = read.result
      changed = { ...read.result, pages: framed(pages.with(index, page), from) }
      books.put(changed)
      for (const record of all.result) {
        const { piece } = record
        const at = (piece.parts ?? []).findIndex((part) => part.page === index)
        if (piece.book !== id || !piece.parts || at === -1) continue
        const parts = piece.parts.with(at, whole)
        putRecord(transaction, { ...record, piece: { ...piece, parts } })
      }
    }
  })
  return changed
}

// Changes what a score that is pages is called, or whether it shows what is
// written on them, and resolves with it as it is stored then.
export async function changePiece(
  id: string,
  how: Partial<Pick<PagesPiece, 'title' | 'composer' | 'hidesMarks'>>,
): Promise<StoredPiece | undefined> {
  let changed: StoredPiece | undefined
  await change([...PIECE], (transaction) => {
    const read: IDBRequest<StoredPiece | undefined> = transaction
      .objectStore('pieces')
      .get(id)
    read.onsuccess = () => {
      if (!read.result || read.result.deleted !== undefined) return
      const piece = { ...read.result.piece, ...how }
      changed = storedPiece(piece, read.result.pages)
      putRecord(transaction, changed)
    }
  })
  tellOfChange()
  return changed
}

// Stores a second score of the same pages, beside the first in its book, and
// resolves with its id. The pages are not stored again, and it is none of the
// book's cuts.
export async function duplicatePiece(id: string): Promise<string> {
  const stored = await loadPiece(id)
  if (!stored) throw new Error('It is no longer in the library.')
  const title = textThatFits('title', `Copy of ${stored.piece.title}`)
  const { cut: _, ...piece } = stored.piece
  const copy = { ...piece, id: newId(), title }
  await change([...PIECE], (transaction) =>
    putRecord(transaction, storedPiece(copy, stored.pages)),
  )
  await standBeside(id, copy.id)
  tellOfChange()
  return copy.id
}

// The scores that are pieces of a book, but for those that are deleted.
export async function piecesOf(book: string): Promise<PagesPiece[]> {
  const all = await run<StoredPiece[]>('pieces', 'readonly', (store) =>
    store.getAll(),
  )
  return all
    .filter(({ piece, deleted }) => piece.book === book && !deleted)
    .map(({ piece }) => piece)
}

// A book as it is cut now. One that is not in the library is not cleared for
// another day.
function asCut(book: StoredBook, cutting: Cutting): StoredBook {
  const isKept = book.begun === undefined
  return { ...book, cutting, ...(!isKept && { begun: Date.now() }) }
}

// The cuts were changed in another tab, which would be lost.
export class CutElsewhere extends Error {}

// Whether a book is cut as it was when that was last known of.
function isStillCut(book: Book, known: Cutting | undefined): boolean {
  return JSON.stringify(book.cutting) === JSON.stringify(known)
}

// Stores how a book is cut now, which was changed from what is `known`. Fails
// with a `CutElsewhere`, and changes nothing, where it is no longer cut so.
export async function saveCutting(
  id: string,
  cutting: Cutting,
  known: Cutting | undefined,
): Promise<void> {
  let isElsewhere = false
  await changeBook(id, (book) => {
    isElsewhere = !isStillCut(book, known)
    return isElsewhere ? book : asCut(book, cutting)
  })
  if (isElsewhere) throw new CutElsewhere()
}

// The scores of a book's list with those of its pieces that are added to it,
// each after that of the nearest piece before it. The others stay as they were
// put there.
function withPieces(
  listed: string[],
  ofPieces: string[],
  isAdded: (score: string) => boolean,
): string[] {
  const scores = [...listed]
  for (const [index, score] of ofPieces.entries()) {
    if (scores.includes(score) || !isAdded(score)) continue
    const before = ofPieces
      .slice(0, index)
      .findLast((one) => scores.includes(one))
    const at = before === undefined ? 0 : scores.indexOf(before) + 1
    scores.splice(at, 0, score)
  }
  return scores
}

// Stores that a score of notes was read of a piece, in one step with its place
// in the book as the library shows it, which is a list under the book's id. It
// takes the place of one that was read of the piece before.
export async function keepRead(
  id: string,
  { piece, score }: { piece: string; score: string },
  isInList: boolean,
): Promise<void> {
  await change([BOOKS, LISTS], (transaction) => {
    const books = transaction.objectStore(BOOKS)
    const lists = transaction.objectStore(LISTS)
    const read: IDBRequest<StoredBook | undefined> = books.get(id)
    const kept: IDBRequest<ScoreList | undefined> = lists.get(id)
    kept.onsuccess = () => {
      const { cutting } = read.result ?? {}
      if (!read.result || !cutting) return
      const earlier = cutting.pieces.find((one) => one.id === piece)?.score
      const pieces = withScore(cutting.pieces, piece, score)
      books.put(asCut(read.result, { ...cutting, pieces }))
      if (!isInList) return
      const { name, scores = [] } = kept.result ?? { name: cutting.name }
      const listed = scores.map((one) => (one === earlier ? score : one))
      const made = pieces.flatMap((one) => one.score ?? [])
      const own = kept.result?.book?.pieces.filter((one) => one !== earlier)
      const list: ScoreList = {
        id,
        name,
        scores: withPieces(
          listed,
          made,
          (one) => one === score || !kept.result,
        ),
        book: {
          ...kept.result?.book,
          pieces: [...new Set([...(own ?? []), ...made])],
        },
      }
      lists.put(list)
    }
  })
}

// Makes each ticked piece of a book a score that is pages, or the score it was
// made before what it is now, and puts the new ones in order in the book as the
// library shows it, a list under the book's id and name. The scores of pieces
// that are no longer ticked, or no longer cut, are deleted together, and can be
// put back as any other. It fails as `saveCutting` does, also where the book is
// gone: the scores that were made in another tab are no piece's here.
export async function keepPieces(
  id: string,
  cutting: Cutting,
  known: Cutting | undefined,
): Promise<void> {
  let isElsewhere = false
  const { name } = cutting
  const pieces = cutting.pieces.map((piece) =>
    piece.isTicked ? { ...piece, score: piece.score ?? newId() } : piece,
  )
  const names = namesIn(pieces)
  const wanted = pieces.flatMap(({ isTicked, score }) =>
    isTicked && score !== undefined ? [score] : [],
  )
  await change([...PIECE, BOOKS, LISTS], (transaction) => {
    const books = transaction.objectStore(BOOKS)
    const lists = transaction.objectStore(LISTS)
    const read: IDBRequest<Book | undefined> = books.get(id)
    const all: IDBRequest<StoredPiece[]> = transaction
      .objectStore('pieces')
      .getAll()
    const kept: IDBRequest<ScoreList | undefined> = lists.get(id)
    kept.onsuccess = () => {
      const book = read.result
      if (!book || !isStillCut(book, known)) {
        isElsewhere = true
        return
      }
      const ofBook = all.result.filter(({ piece }) => piece.book === id)
      const now = Date.now()
      books.put({ ...book, name, cutting: { ...cutting, pieces } })
      for (const record of ofBook) {
        const { piece, deleted } = record
        const isDropped = piece.cut && !wanted.includes(piece.id)
        if (isDropped && !deleted) {
          putRecord(transaction, deletedNow(record, now))
        }
      }
      const whole = wholeOf(ofBook, book)
      const parts = partsOfPieces(pieces, book.pages)
      for (const [index, { score, isTicked, typed }] of pieces.entries()) {
        if (!isTicked || score === undefined) continue
        const record = ofBook.find((one) => one.id === score)
        const given = textThatFits('title', titleIn(name, names[index] ?? ''))
        const ofPiece = parts[index] ?? []
        const piece: PagesPiece = {
          // What else was set for the score stays.
          ...record?.piece,
          id: score,
          title: titleKept(given, typed, record?.piece),
          composer: record?.piece.composer ?? whole?.piece.composer ?? '',
          cut: { title: given, ...(typed !== undefined && { typed }) },
          book: id,
          parts: ofPiece,
        }
        const isAsItWas =
          record?.deleted === undefined &&
          JSON.stringify(piece) === JSON.stringify(record?.piece)
        if (isAsItWas) continue
        putRecord(transaction, storedPiece(piece, pagesUnder(ofPiece)))
      }
      // What the user did to the list stays: its name, its order, what else was
      // put in it, and what was taken out.
      const {
        name: listed = book.name,
        scores = [],
        book: { titled: _, ...before } = { pieces: [] },
      } = kept.result ?? {}
      const called = listed === book.name ? name : listed
      const isAdded = (score: string) =>
        !kept.result ||
        !ofBook.some((one) => one.id === score && one.deleted === undefined)
      const list: ScoreList = {
        id,
        name: called,
        scores: withPieces(scores, wanted, isAdded),
        book: {
          ...before,
          pieces: [...new Set([...before.pieces, ...wanted])],
          ...(whole && { whole: whole.id }),
          ...(called !== name && { titled: name }),
        },
      }
      lists.put(list)
    }
  })
  if (isElsewhere) throw new CutElsewhere()
  tellOfChange()
}

// What a score is called once its piece is kept again: the title that gives it,
// but for one that was given to the score itself, which stays until the piece is
// given another name.
function titleKept(
  given: string,
  typed: string | undefined,
  made: PagesPiece | undefined,
): string {
  const isItsOwn = made?.cut && made.title !== made.cut.title
  return isItsOwn && made.cut?.typed === typed ? made.title : given
}
