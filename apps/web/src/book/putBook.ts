// Stores a book, and that it is to be synced as it is now.

import { BESIDES, besideOfBook, type Beside } from '../besides.ts'
import { BOOKS, type StoredBook } from '../db.ts'
import { lacking, withCurrentPacks } from './packs.ts'

// The stores that a write of a book writes to.
export const BOOK_AND_BESIDE = [BOOKS, BESIDES] as const

// Puts a book over whatever is there. One that was not kept yet is not synced.
export function putBook(transaction: IDBTransaction, book: StoredBook): void {
  if (book.begun === undefined) putKeptBook(transaction, book)
  else transaction.objectStore(BOOKS).put(book)
}

// Puts a book that is kept, and gives the record beside it.
export function putKeptBook(
  transaction: IDBTransaction,
  changed: StoredBook,
): Beside {
  const book = withCurrentPacks(changed)
  transaction.objectStore(BOOKS).put(book)
  const beside = besideOfBook(
    book.id,
    (book.packs ?? []).map(({ id }) => id),
    lacking(book).length > 0 ? 'toSend' : undefined,
  )
  transaction.objectStore(BESIDES).put(beside)
  return beside
}
