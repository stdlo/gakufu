// Which scores of the library are a book's, for a book from before the library
// showed each as one row.

import type { Book } from '@gakufu/pages'
import type { StoredBook } from '../db.ts'
import { nameIn, type ScoreList } from '../lists.ts'
import type { Listed, StoredPiece } from '../stored.ts'

// The score that is all the pages of a book, among the scores that are pages
// of it: the one with the book's name, where it was duplicated.
export function wholeOf(
  ofBook: StoredPiece[],
  { name }: Book,
): StoredPiece | undefined {
  const uncut = ofBook.filter(({ piece }) => !piece.parts)
  return uncut.find(({ title }) => title === name) ?? uncut[0]
}

export type ToGather = {
  lists: ScoreList[]
  // The books whose pages are here, with the scores that were made of each.
  books: StoredBook[]
  pieces: StoredPiece[]
  listed: Listed[]
  // The scores that were read from pages, which are kept beside them.
  fromPages: ReadonlySet<string>
}

// The books whose pages are here that are to be stored, each as the list it is.
// What a person did to a book's list stays: its name, its order, and what was
// put in it or taken out.
function booksOfPages({ lists, books, pieces }: ToGather): ScoreList[] {
  return books.flatMap((book): ScoreList[] => {
    const { id, cutting, begun } = book
    const list = lists.find((one) => one.id === id)
    const made = cutting?.pieces.flatMap(({ score }) => score ?? []) ?? []
    // A score that was read alone stands by itself.
    if (!cutting || list?.book || made.length < (list ? 1 : 2)) return []
    const ofBook = pieces.filter(({ piece }) => piece.book === id)
    const whole = wholeOf(ofBook, book)?.id
    // What its scores were named after: the book as it was last kept, or as it
    // was cut where it was only read into notes.
    const titled = begun === undefined ? book.name : cutting.name
    const name = list?.name ?? titled
    return [
      {
        id,
        name,
        scores: list?.scores ?? made,
        book: {
          pieces: made,
          ...(whole !== undefined && { whole }),
          ...(name !== titled && { titled, isNamed: true }),
        },
      },
    ]
  })
}

// The books that an app from before the library showed each as one row stored as
// plain lists since that was done.
export function booksToGatherAgain(library: ToGather): ScoreList[] {
  const isStored = new Set(library.lists.map(({ id }) => id))
  return booksOfPages(library).filter(({ id }) => isStored.has(id))
}

// All the books that are to be stored, the first time.
export function booksToGather(library: ToGather): ScoreList[] {
  const { lists, listed, fromPages } = library
  const ofPages = booksOfPages(library)

  // The pages of a book that was read into notes are not kept, so nothing but
  // its list says what was read of it: the scores that have its name and a
  // number, as a piece has that was given no name of its own.
  const titles = new Map(listed.map(({ id, title }) => [id, title]))
  const taken = new Set(
    [...lists, ...ofPages].flatMap(({ book }) => book?.pieces ?? []),
  )
  const ofNotes = lists.flatMap((list): ScoreList[] => {
    if (list.book || ofPages.some(({ id }) => id === list.id)) return []
    const read = list.scores.filter((id) => {
      const title = titles.get(id) ?? ''
      const name = nameIn(list.name, title)
      const isNumbered = name !== title && /^(Copy of )?No\. \d/.test(name)
      return isNumbered && fromPages.has(id) && !taken.has(id)
    })
    return read.length > 1
      ? [{ ...list, book: { pieces: read, isGuessed: true } }]
      : []
  })
  return [...ofPages, ...ofNotes]
}
