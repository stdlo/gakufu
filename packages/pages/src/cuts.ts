// The pieces a book is cut into: where each begins and ends, whether it is to
// be made a score, and what it is called.

import type { BookPage, Part } from './book.ts'
import { linesThatBegin } from './linesThatBegin.ts'

// A height on a page, in the pixels of its picture. Pages are counted from 0.
export type Place = { page: number; y: number }

export type Piece = {
  id: string
  start: Place
  // Where it ends, unless at the next one's start or the book's end.
  end?: Place
  // What was typed as its name in the book, where it has no counted number.
  typed?: string
  // Whether a score is to be made of it.
  isTicked: boolean
  // The score that was made of it.
  score?: string
}

// How a book is being cut: the name its pieces are to be under, and what plays
// their lines of one staff, where that was said.
export type Cutting = { name: string; pieces: Piece[]; instrument?: string }

type Pages = Pick<BookPage, 'height'>[]

export function compared(one: Place, other: Place): number {
  return one.page - other.page || one.y - other.y
}

export function isSamePlace(one: Place, other: Place): boolean {
  return compared(one, other) === 0
}

// Every place a book can be cut at, in order.
export function placesIn(pages: Pick<BookPage, 'cuts'>[]): Place[] {
  return pages.flatMap(({ cuts }, page) => cuts.map((y) => ({ page, y })))
}

// The pieces that a book's pages show it to have, all ticked. The first begins
// with the book, so that no page is left out on which no line was found.
export function piecesFound(
  pages: Pick<BookPage, 'lines'>[],
  newId: () => string,
): Piece[] {
  const places = pages.flatMap(({ lines }, page) =>
    lines.map(({ cut }) => ({ page, y: cut })),
  )
  const begins = linesThatBegin(pages)
  const others = places.filter((_, line) => line > 0 && begins[line])
  return [{ page: 0, y: 0 }, ...others].map((start) => ({
    id: newId(),
    start,
    isTicked: true,
  }))
}

// An end that the next piece has come to or gone past is no end any more.
function withoutIdleEnds(pieces: Piece[]): Piece[] {
  return pieces.map((piece, index) => {
    const next = pieces[index + 1]
    if (!piece.end || !next || compared(piece.end, next.start) < 0) return piece
    const { end: _, ...endless } = piece
    return endless
  })
}

// Begins a piece at this place: the rest of the piece it is in, ticked as that
// is, or what was in none.
export function cutAt(pieces: Piece[], place: Place, id: string): Piece[] {
  if (pieces.some(({ start }) => isSamePlace(start, place))) return pieces
  const index = pieces.findLastIndex(({ start }) => compared(start, place) < 0)
  const piece = pieces[index]
  const isInside = piece && !(piece.end && compared(piece.end, place) <= 0)
  const cut: Piece = {
    id,
    start: place,
    ...(isInside && piece.end && { end: piece.end }),
    isTicked: isInside ? piece.isTicked : true,
  }
  return withoutIdleEnds(pieces.toSpliced(index + 1, 0, cut))
}

// Takes away the cut a piece begins at, which joins it to the one before. The
// two are ticked if either was.
export function joined(pieces: Piece[], id: string): Piece[] {
  const index = pieces.findIndex((piece) => piece.id === id)
  const piece = pieces[index]
  const before = pieces[index - 1]
  if (!piece || !before) return pieces
  const { end: _, ...endless } = before
  const both = {
    ...endless,
    ...(piece.end && { end: piece.end }),
    isTicked: before.isTicked || piece.isTicked,
  }
  return pieces.toSpliced(index - 1, 2, both)
}

// The pieces once a score was made of one of them, which is then not ticked.
export function withScore(pieces: Piece[], id: string, score: string): Piece[] {
  return pieces.map((piece) =>
    piece.id === id ? { ...piece, score, isTicked: false } : piece,
  )
}

// The place that is so many after another, or the last there is that way.
export function placeFrom(places: Place[], from: Place, by: number): Place {
  const index = places.findIndex((place) => isSamePlace(place, from))
  return places[index + by] ?? from
}

// Of the places between two others, neither of which it may be, the last that
// is no further than what is asked for, or else the first.
function freePlace(
  places: Place[],
  asked: Place,
  after: Place | undefined,
  before: Place | undefined,
): Place | undefined {
  const free = places.filter(
    (one) =>
      (!after || compared(one, after) > 0) &&
      (!before || compared(one, before) < 0),
  )
  return free.findLast((one) => compared(one, asked) <= 0) ?? free[0]
}

// Moves the place a piece begins at, no further than leaves something of the
// piece before and of its own.
export function movedTo(
  pieces: Piece[],
  id: string,
  place: Place,
  places: Place[],
): Piece[] {
  const index = pieces.findIndex((piece) => piece.id === id)
  const piece = pieces[index]
  if (!piece) return pieces
  const before = pieces[index - 1]
  const until = piece.end ?? pieces[index + 1]?.start
  const start = freePlace(places, place, before?.start, until)
  if (!start || isSamePlace(start, piece.start)) return pieces
  return withoutIdleEnds(pieces.with(index, { ...piece, start }))
}

// Has a piece end at a place before the next one begins, or with none, where
// that begins.
export function endedAt(
  pieces: Piece[],
  id: string,
  place: Place | undefined,
  places: Place[],
): Piece[] {
  const index = pieces.findIndex((piece) => piece.id === id)
  const piece = pieces[index]
  if (!piece) return pieces
  const { end: _, ...endless } = piece
  const next = pieces[index + 1]?.start
  const end = place && freePlace(places, place, piece.start, next)
  if (end && piece.end && isSamePlace(end, piece.end)) return pieces
  return pieces.with(index, end ? { ...endless, end } : endless)
}

// The parts of the pages between two places: from the top of the book where no
// start is given, and to its foot where no end is.
export function partsBetween(
  start: Place = { page: 0, y: 0 },
  end: Place = { page: Infinity, y: Infinity },
  pages: Pages,
): Part[] {
  return pages
    .slice(start.page, end.page + 1)
    .map(({ height }, index) => {
      const page = start.page + index
      return {
        page,
        top: page === start.page ? start.y : 0,
        bottom: page === end.page ? Math.min(end.y, height) : height,
      }
    })
    .filter(({ top, bottom }) => bottom > top)
}

// The parts of the pages each piece has, in order.
export function partsOfPieces(
  pieces: Pick<Piece, 'start' | 'end'>[],
  pages: Pages,
): Part[][] {
  return pieces.map(({ start, end }, index) =>
    partsBetween(start, end ?? pieces[index + 1]?.start, pages),
  )
}

// A name that is a number, with a letter or none, as “12a” or “No. 12a”.
const NUMBERED = /^(?:no?\.?\s*)?((\d+)[a-z]?)$/i

// What a piece is called from what was typed: a number alone is “No.” that.
function nameTyped(typed: string): string {
  const name = typed.trim()
  const [, number] = NUMBERED.exec(name) ?? []
  return number === undefined ? name : `No. ${number}`
}

// What each piece is called in the book: what was typed for it, or a number,
// which counts on from the last one before it, typed or not. A name with no
// number is not counted, and nor is the only piece of a book.
export function namesIn(pieces: Pick<Piece, 'typed'>[]): string[] {
  let count = 0
  return pieces.map(({ typed }) => {
    const name = nameTyped(typed ?? '')
    if (name) {
      const [, , number] = NUMBERED.exec(name) ?? []
      if (number !== undefined) count = Number(number)
      return name
    }
    if (pieces.length === 1) return ''
    count += 1
    return `No. ${count}`
  })
}

// The title of a piece's score.
export function titleIn(book: string, name: string): string {
  return [book.trim(), name].filter((part) => part !== '').join(', ')
}
