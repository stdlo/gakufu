// Changes the books in the library and the scores that are pages of them. A
// book's pages are stored once, however many scores are pieces of it, and are
// cleared with the last of these, by `clearDeleted`.

import {
  pagesUnder,
  partsOf,
  partsOfCuts,
  titlesOf,
  type Book,
  type KeptCut,
  type PagesPiece,
} from '@gakufu/pages'
import { nameThatFits } from '@gakufu/core'
import {
  BOOKS,
  library,
  LISTS,
  newId,
  PIECE,
  putRecord,
  run,
  tellOfChange,
  type StoredBook,
} from '../db.ts'
import { askToKeep } from '../keeping.ts'
import type { ScoreList } from '../lists.ts'
import { storedPiece, type StoredPiece } from '../stored.ts'
import { BOOK_BYTES, bytesOf } from './bookBytes.ts'
import { loadPiece } from './books.ts'

// Runs one change in one transaction, and resolves once it is stored. The
// commit is not asked for, since some of what is written waits for a read.
async function change(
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

// Says that a book's pages are being taken, so that they are cleared if they
// are never kept.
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
  return change([BOOKS, BOOK_BYTES], (transaction) => {
    transaction.objectStore(BOOKS).delete(id)
    transaction.objectStore(BOOK_BYTES).delete(bytesOf(id))
  })
}

// Changes a book as it is stored then, which another tab may have changed, and
// resolves with it.
export async function changeBook(
  id: string,
  made: (book: Book) => Book,
): Promise<Book | undefined> {
  let changed: Book | undefined
  await change([BOOKS], (transaction) => {
    const store = transaction.objectStore(BOOKS)
    const read: IDBRequest<Book | undefined> = store.get(id)
    read.onsuccess = () => {
      if (!read.result) return
      changed = made(read.result)
      store.put(changed)
    }
  })
  return changed
}

// Changes what a score that is pages is called, and resolves with it as it is
// stored then.
export async function rename(
  id: string,
  named: Partial<Pick<PagesPiece, 'title' | 'composer'>>,
): Promise<StoredPiece | undefined> {
  let changed: StoredPiece | undefined
  await change([...PIECE], (transaction) => {
    const read: IDBRequest<StoredPiece | undefined> = transaction
      .objectStore('pieces')
      .get(id)
    read.onsuccess = () => {
      if (!read.result || read.result.deleted !== undefined) return
      const piece = { ...read.result.piece, ...named }
      if (piece.cut && named.title !== undefined) piece.cut = 'named'
      changed = storedPiece(piece, read.result.pages)
      putRecord(transaction, changed)
    }
  })
  tellOfChange()
  return changed
}

// Stores a second score of the same pages, and resolves with its id. The pages
// are not stored again, and it is none of the book's cuts.
export async function duplicatePiece(id: string): Promise<string> {
  const stored = await loadPiece(id)
  if (!stored) throw new Error('It is no longer in the library.')
  const { cut: _, ...piece } = stored.piece
  const title = nameThatFits('title', `Copy of ${piece.title}`)
  const copy = { ...piece, id: newId(), title }
  await change([...PIECE], (transaction) =>
    putRecord(transaction, storedPiece(copy, stored.pages)),
  )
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

// Makes the scores that were cut from a book what `cuts`, in order, say they
// are, and a list of them under the book's id and name. One that is no longer
// cut is gone for good: it held nothing but its place and its name.
export async function saveCuts(book: Book, cuts: KeptCut[]): Promise<void> {
  const parts = partsOfCuts(cuts, book.pages)
  const titles = titlesOf(cuts, book.name)
  await change([...PIECE, BOOKS, LISTS], (transaction) => {
    const pieces = transaction.objectStore('pieces')
    const lists = transaction.objectStore(LISTS)
    transaction.objectStore(BOOKS).put(book)
    const all: IDBRequest<StoredPiece[]> = pieces.getAll()
    const kept: IDBRequest<ScoreList | undefined> = lists.get(book.id)
    kept.onsuccess = () => {
      const ofBook = all.result.filter(({ piece }) => piece.book === book.id)
      const composer = ofBook.find(({ piece }) => !piece.parts)?.piece.composer
      const wanted = new Set(cuts.map(({ id }) => id))
      const dropped = ofBook
        .filter(({ piece, deleted }) => piece.cut && !deleted)
        .filter(({ id }) => !wanted.has(id))
        .map(({ id }) => id)
      for (const id of dropped) {
        pieces.delete(id)
        transaction.objectStore('listed').delete(id)
      }
      for (const [index, { id, title }] of cuts.entries()) {
        const before = ofBook.find((one) => one.id === id)?.piece
        const piece: PagesPiece = {
          id,
          title: titles[index] ?? book.name,
          composer: before?.composer ?? composer ?? '',
          cut: title === undefined ? 'numbered' : 'named',
          book: book.id,
          parts: parts[index] ?? [],
        }
        if (JSON.stringify(piece) === JSON.stringify(before)) continue
        putRecord(
          transaction,
          storedPiece(piece, pagesUnder(parts[index] ?? [])),
        )
      }
      // What else the user put in the list stays in it, after the pieces.
      const others = (kept.result?.scores ?? []).filter(
        (id) => !wanted.has(id) && !dropped.includes(id),
      )
      const scores = [...cuts.map(({ id }) => id), ...others]
      if (scores.length === 0) lists.delete(book.id)
      else lists.put({ id: book.id, name: book.name, scores })
    }
  })
  tellOfChange()
}
