import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  cutAt,
  joined,
  movedTo,
  namesIn,
  partsOf,
  piecesFrom,
  titleIn,
  type Piece,
} from '../src/bookPieces.ts'

// Three pieces of a book of eight lines, which begin at 0, 3, and 5.
const PIECES: Piece[] = [
  { id: 0, first: 0, isTicked: true },
  { id: 3, first: 3, isTicked: false },
  { id: 5, first: 5, isTicked: true },
]
const LINES = 8

const firsts = (pieces: Piece[]) => pieces.map(({ first }) => first)
const ticks = (pieces: Piece[]) => pieces.map(({ isTicked }) => isTicked)

test('a book has a ticked piece from each line that begins one', () => {
  const pieces = piecesFrom([true, false, true, true])
  assert.deepEqual(firsts(pieces), [0, 2, 3])
  assert.deepEqual(ticks(pieces), [true, true, true])
})

test('a piece cut in two is read or left in both parts, and a line that begins a piece can’t be cut again', () => {
  const cut = cutAt(PIECES, 4)
  assert.deepEqual(firsts(cut), [0, 3, 4, 5])
  assert.deepEqual(ticks(cut), [true, false, false, true])
  assert.equal(new Set(cut.map(({ id }) => id)).size, 4)
  assert.deepEqual(cutAt(PIECES, 5), PIECES)
})

test('two pieces joined are one from the first of their lines, read if either was', () => {
  const [, , last] = PIECES
  assert.deepEqual(joined(PIECES, 5), [
    PIECES[0],
    { id: 3, first: 3, isTicked: true },
  ])
  assert.deepEqual(joined(PIECES, 3), [PIECES[0], last])
  // The first has none before it.
  assert.deepEqual(joined(PIECES, 0), PIECES)
})

test('a cut moves between the cuts on either side of it, and leaves each piece a line', () => {
  assert.deepEqual(firsts(movedTo(PIECES, 3, 1, LINES)), [0, 1, 5])
  assert.deepEqual(firsts(movedTo(PIECES, 3, 0, LINES)), [0, 1, 5])
  assert.deepEqual(firsts(movedTo(PIECES, 3, 7, LINES)), [0, 4, 5])
  assert.deepEqual(firsts(movedTo(PIECES, 5, 9, LINES)), [0, 3, 7])
  assert.deepEqual(firsts(movedTo(PIECES, 0, 1, LINES)), [0, 3, 5])
})

function namesOf(...typed: (string | undefined)[]): string[] {
  return namesIn(
    typed.map((one, first) => ({
      id: first,
      first,
      isTicked: true,
      ...(one !== undefined && { typed: one }),
    })),
  )
}

test('pieces are numbered from 1, and go on from a number that is typed', () => {
  assert.deepEqual(namesOf(undefined, undefined, '14', undefined), [
    'No. 1',
    'No. 2',
    'No. 14',
    'No. 15',
  ])
  assert.deepEqual(namesOf('No. 12', '12a', undefined), [
    'No. 12',
    'No. 12a',
    'No. 13',
  ])
})

test('a piece with a name of its own is not counted, and one whose name is emptied is', () => {
  assert.deepEqual(namesOf(undefined, 'Coda', undefined, ' '), [
    'No. 1',
    'Coda',
    'No. 2',
    'No. 3',
  ])
})

test('the only piece of a book has no number until one is typed', () => {
  assert.deepEqual(namesOf(undefined), [''])
  assert.deepEqual(namesOf('3'), ['No. 3'])
})

test('a piece’s title is the book’s name and its own', () => {
  assert.equal(titleIn('Evening studies', 'No. 1'), 'Evening studies, No. 1')
  assert.equal(titleIn('Evening studies', ''), 'Evening studies')
})

test('a piece has its part of each page it is on, from its first line to the next piece’s', () => {
  const page = { height: 1000 }
  const pages = [
    { ...page, lines: [{ cut: 0 }, { cut: 300 }, { cut: 500 }, { cut: 700 }] },
    { ...page, lines: [{ cut: 0 }, { cut: 400 }, { cut: 600 }, { cut: 800 }] },
  ]
  assert.deepEqual(partsOf(PIECES, pages), [
    [{ page: 0, top: 0, bottom: 700, line: 0, cuts: [300, 500] }],
    [
      { page: 0, top: 700, bottom: 1000, line: 3, cuts: [] },
      { page: 1, top: 0, bottom: 400, line: 4, cuts: [] },
    ],
    [{ page: 1, top: 400, bottom: 1000, line: 5, cuts: [600, 800] }],
  ])
})
