// The pieces a book of music is cut into before it is read: where each
// begins, whether it is to be read, and what it is called.

export type Piece = {
  // What tells it from the others while cuts are moved.
  id: number
  // The first of its lines, counted from 0 over the whole book. It goes on to
  // the next piece's.
  first: number
  isTicked: boolean
  // What was typed as its name in the book, where it has no counted number.
  typed?: string
}

// The pieces that begin at these lines of a book.
export function piecesFrom(begins: boolean[]): Piece[] {
  return begins.flatMap((isFirst, line) =>
    isFirst ? [{ id: line, first: line, isTicked: true }] : [],
  )
}

function newPieceId(pieces: Piece[]): number {
  return Math.max(...pieces.map(({ id }) => id)) + 1
}

// Cuts the piece that has this line in two there. Both are read if it was.
export function cutAt(pieces: Piece[], line: number): Piece[] {
  const index = pieces.findLastIndex(({ first }) => first < line)
  const piece = pieces[index]
  if (!piece || pieces[index + 1]?.first === line) return pieces
  const { isTicked } = piece
  const cut = { id: newPieceId(pieces), first: line, isTicked }
  return pieces.toSpliced(index + 1, 0, cut)
}

// Takes away the cut a piece begins at, which joins it to the one before. The
// two are read if either was.
export function joined(pieces: Piece[], id: number): Piece[] {
  const index = pieces.findIndex((piece) => piece.id === id)
  const piece = pieces[index]
  const before = pieces[index - 1]
  if (!piece || !before) return pieces
  const isTicked = before.isTicked || piece.isTicked
  return pieces.toSpliced(index - 1, 2, { ...before, isTicked })
}

// Moves the cut a piece begins at to another line, no further than leaves a
// line to the piece before and one to its own.
export function movedTo(
  pieces: Piece[],
  id: number,
  line: number,
  lines: number,
): Piece[] {
  const index = pieces.findIndex((piece) => piece.id === id)
  const piece = pieces[index]
  const before = pieces[index - 1]
  if (!piece || !before) return pieces
  const last = (pieces[index + 1]?.first ?? lines) - 1
  const first = Math.min(last, Math.max(before.first + 1, line))
  return first === piece.first
    ? pieces
    : pieces.with(index, { ...piece, first })
}

// A name that begins with a number, as “12a” or “No. 12a”, and the number.
const NUMBERED = /^(?:no?\.?\s*)?((\d+).*)$/i

// What a piece is called from what was typed: a number alone is “No.” that.
export function nameTyped(typed: string): string {
  const name = typed.trim()
  const [, number] = NUMBERED.exec(name) ?? []
  return number === undefined ? name : `No. ${number}`
}

// What each piece is called in the book: what was typed for it, or a number,
// which counts on from the last one before it, typed or not. A name with no
// number is not counted, and nor is the only piece of a book.
export function namesIn(pieces: Piece[]): string[] {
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

// The part of a page a piece has: the numbers of its lines there, and the
// heights it is between.
export type PartOfPage = {
  page: number
  top: number
  bottom: number
  // The first of these lines, counted over the whole book, and where on the
  // page each line that follows can be cut from the one before.
  line: number
  cuts: number[]
}

type PageOfLines = { height: number; lines: { cut: number }[] }

// The parts of the pages each piece has, from its first line to the next
// piece's.
export function partsOf(pieces: Piece[], pages: PageOfLines[]): PartOfPage[][] {
  const count = pages.reduce((sum, { lines }) => sum + lines.length, 0)
  return pieces.map((piece, index) => {
    const end = pieces[index + 1]?.first ?? count
    let before = 0
    return pages.flatMap(({ height, lines }, page) => {
      const start = before
      before += lines.length
      const from = Math.max(piece.first, start) - start
      const to = Math.min(end, before) - start
      const top = lines[from]?.cut
      if (from >= to || top === undefined) return []
      return [
        {
          page,
          top,
          bottom: lines[to]?.cut ?? height,
          line: start + from,
          cuts: lines.slice(from + 1, to).map(({ cut }) => cut),
        },
      ]
    })
  })
}
