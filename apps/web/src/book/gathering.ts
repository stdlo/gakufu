// Which scores of the library are a book's, for a book from before the library
// showed each as one row.

import type { Book } from '@gakufu/pages'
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

// The books that are to be stored, each as the list it is. What a person did
// to a book's list stays: its name, its order, and what was put in it or taken
// out.
export function booksToGather(library: {
  lists: ScoreList[]
  // The books whose pages are here, with the scores that were made of each.
  books: Book[]
  pieces: StoredPiece[]
  listed: Listed[]
  // The scores that were read from pages, which are kept beside them.
  fromPages: ReadonlySet<string>
}): ScoreList[] {
  const { lists, books, pieces, listed, fromPages } = library
  const ofPages = books.flatMap((book): ScoreList[] => {
    const { id, cutting } = book
    const list = lists.find((one) => one.id === id)
    const made = cutting?.pieces.flatMap(({ score }) => score ?? []) ?? []
    // A score that was read alone stands by itself.
    if (!cutting || list?.book || made.length < (list ? 1 : 2)) return []
    const ofBook = pieces.filter(({ piece }) => piece.book === id)
    const whole = wholeOf(ofBook, book)?.id
    return [
      {
        id,
        name: list?.name ?? cutting.name,
        scores: list?.scores ?? made,
        book: { pieces: made, ...(whole !== undefined && { whole }) },
      },
    ]
  })

  // The pages of a book that was read into notes are not kept, so nothing but
  // its list says what was read of it: the scores that have its name before
  // their own.
  const titles = new Map(listed.map(({ id, title }) => [id, title]))
  const taken = new Set(
    [...lists, ...ofPages].flatMap(({ book }) => book?.pieces ?? []),
  )
  const ofNotes = lists.flatMap((list): ScoreList[] => {
    if (list.book || ofPages.some(({ id }) => id === list.id)) return []
    const read = list.scores.filter((id) => {
      const title = titles.get(id) ?? ''
      const isNamedForIt = nameIn(list.name, title) !== title
      return isNamedForIt && fromPages.has(id) && !taken.has(id)
    })
    return read.length > 1 ? [{ ...list, book: { pieces: read } }] : []
  })
  return [...ofPages, ...ofNotes]
}
