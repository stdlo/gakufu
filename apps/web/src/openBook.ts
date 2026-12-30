// The book of music that is open to be cut into its pieces. It is held here
// and nowhere else: a page that is loaded again has none.

import type { DrawnPage } from '@gakufu/reader/draw'
import type { Piece } from './bookPieces.ts'
import { newId } from './db.ts'
import type { Made } from './readBook.ts'

// Its page's address.
export const BOOK_ADDRESS = '#/pieces'

export type Book = {
  name: string
  // The pages with music on them.
  pages: DrawnPage[]
  pieces: Piece[]
}

export type OpenBook = Book & {
  // The address of each page's picture, to show it by.
  urls: string[]
  // The list its scores go in where there are several, and those made so far.
  list: string
  made: Made[]
}

let open: OpenBook | undefined

export function getBook(): OpenBook | undefined {
  return open
}

// Keeps what was done to the open book, for when its page is left and gone
// back to.
export function keepBook(book: OpenBook): void {
  open = book
}

export function openBook(book: Book): void {
  closeBook()
  const urls = book.pages.map(({ picture }) => URL.createObjectURL(picture))
  open = { ...book, urls, list: newId(), made: [] }
  location.hash = BOOK_ADDRESS
}

export function closeBook(): void {
  for (const url of open?.urls ?? []) URL.revokeObjectURL(url)
  open = undefined
}
