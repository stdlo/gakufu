// Where a book's bytes, and what is written on it, are in the library.

// The store of the bytes, which `bookBytes.ts` reads and writes.
export const BOOK_BYTES = 'bookBytes'

// Every key of what is stored under one book's id, its bytes and its marks.
export function keysOf(book: string): IDBKeyRange {
  return IDBKeyRange.bound([book], [book, []])
}
