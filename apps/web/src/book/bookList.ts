// A book as the library shows it: a list under the book's id, with the scores
// that are its own.

import type { Book } from '@gakufu/pages'
import type { ScoreList } from '../lists.ts'
import type { StoredPiece } from '../stored.ts'

// The score that is all the pages of a book, among the scores that are pages
// of it: the one with the book's name, where it was duplicated.
export function wholeOf(
  ofBook: StoredPiece[],
  { name }: Pick<Book, 'name'>,
): StoredPiece | undefined {
  const uncut = ofBook.filter(({ piece }) => !piece.parts)
  return uncut.find(({ title }) => title === name) ?? uncut[0]
}

// The scores of a book's list with those of its pieces that are added to it,
// each after that of the nearest piece before it. The others stay as they were
// put there.
export function withPieces(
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

type Cut = Pick<Book, 'id' | 'name' | 'cutting'>

const piecesIn = (book: Cut | undefined) =>
  (book?.cutting?.pieces ?? []).flatMap(({ isTicked, score }) =>
    isTicked && score !== undefined ? [score] : [],
  )

// The list of a book that another device cut or renamed, where that changes it.
// Lists stay on their device, so it is made here with the first of the pieces,
// and what was done to it here stays: its name, its order, what was put in it
// or taken out, and that it was deleted.
export function listOfCut(
  list: ScoreList | undefined,
  book: Cut,
  before: Cut | undefined,
  ofBook: StoredPiece[],
): ScoreList | undefined {
  const { id, cutting } = book
  const known = piecesIn(before)
  if (!cutting || (!list && known.length > 0)) return undefined
  const cut = piecesIn(book)
  if (cut.length === 0) return undefined
  const isNamedHere = list && list.name !== before?.cutting?.name
  const name = isNamedHere ? list.name : cutting.name
  const { titled: _, ...own } = list?.book ?? { pieces: [] }
  const whole = own.whole ?? wholeOf(ofBook, book)?.id
  return {
    id,
    name,
    scores: withPieces(
      list?.scores ?? [],
      cut,
      (score) => !known.includes(score),
    ),
    book: {
      ...own,
      pieces: [...new Set([...own.pieces, ...cut])],
      ...(whole !== undefined && { whole }),
      ...(name !== cutting.name && { titled: cutting.name }),
    },
  }
}
