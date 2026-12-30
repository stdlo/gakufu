import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  cutAt,
  endedAt,
  joined,
  movedTo,
  namesIn,
  partsBetween,
  partsOfPieces,
  piecesFound,
  placeFrom,
  placesIn,
  titleIn,
  type Piece,
  type Place,
} from '../src/cuts.ts'
import type { PrintedLine } from '../src/printedLines.ts'

// Two pages, each to be cut at its top and at 300, 500, and 700.
const PAGES = [0, 1].map(() => ({ height: 1000, cuts: [0, 300, 500, 700] }))
const PLACES = placesIn(PAGES)

const at = (page: number, y: number): Place => ({ page, y })

// Three pieces: from the top of the first page, from its last line on over the
// second page's first, and from there to the book's end.
const PIECES: Piece[] = [
  { id: 'a', start: at(0, 0), isTicked: true },
  { id: 'b', start: at(0, 700), isTicked: false },
  { id: 'c', start: at(1, 300), isTicked: true },
]

const starts = (pieces: Piece[]) =>
  pieces.map(({ start }) => [start.page, start.y])
const ticks = (pieces: Piece[]) => pieces.map(({ isTicked }) => isTicked)

function line(cut: number, end: PrintedLine['end']): PrintedLine {
  return {
    staves: 1,
    left: 100,
    right: 900,
    top: cut + 60,
    bottom: cut + 100,
    unit: 10,
    end,
    isNamed: true,
    cut,
  }
}

test('a book is found to have a ticked piece from its top, and from each other line that begins one', () => {
  const unread = { lines: [] }
  const first = { lines: [line(0, 'other'), line(300, 'final')] }
  const second = { lines: [line(0, 'final'), line(400, 'other')] }
  let count = 0
  const pieces = piecesFound([unread, first, second], () => `${(count += 1)}`)
  assert.deepEqual(pieces, [
    { id: '1', start: at(0, 0), isTicked: true },
    { id: '2', start: at(2, 0), isTicked: true },
    { id: '3', start: at(2, 400), isTicked: true },
  ])
})

test('a piece cut in two is ticked or not in both parts, and where a piece begins no other can', () => {
  const cut = cutAt(PIECES, at(1, 0), 'd')
  assert.deepEqual(starts(cut), [
    [0, 0],
    [0, 700],
    [1, 0],
    [1, 300],
  ])
  assert.deepEqual(ticks(cut), [true, false, false, true])
  assert.deepEqual(cutAt(PIECES, at(1, 300), 'd'), PIECES)
})

test('of a piece that a score was made of, cut in two, the first part keeps the score, and joined again too', () => {
  const read = PIECES.map((piece) => ({ ...piece, score: `of ${piece.id}` }))
  const cut = cutAt(read, at(0, 300), 'd')
  assert.deepEqual(
    cut.slice(0, 2).map(({ id, score }) => [id, score]),
    [
      ['a', 'of a'],
      ['d', undefined],
    ],
  )
  assert.deepEqual(joined(cut, 'd'), read)
})

test('a piece cut in two ends where it ended', () => {
  const ended = endedAt(PIECES, 'c', at(1, 700), PLACES)
  const cut = cutAt(ended, at(1, 500), 'd')
  assert.deepEqual(cut.slice(2), [
    { id: 'c', start: at(1, 300), isTicked: true },
    { id: 'd', start: at(1, 500), end: at(1, 700), isTicked: true },
  ])
})

test('what is in no piece can be cut into one, which is ticked', () => {
  const ended = endedAt(PIECES, 'b', at(1, 0), PLACES)
  assert.deepEqual(cutAt(ended, at(1, 0), 'd').slice(1, 3), [
    { id: 'b', start: at(0, 700), isTicked: false },
    { id: 'd', start: at(1, 0), isTicked: true },
  ])
})

test('two pieces joined are one, ticked if either was, that ends where the second did', () => {
  const [first, , last] = PIECES
  assert.deepEqual(joined(PIECES, 'c'), [
    first,
    { id: 'b', start: at(0, 700), isTicked: true },
  ])
  assert.deepEqual(joined(PIECES, 'b'), [first, last])
  const ended = endedAt(
    endedAt(PIECES, 'a', at(0, 500), PLACES),
    'b',
    at(1, 0),
    PLACES,
  )
  assert.deepEqual(joined(ended, 'b')[0], {
    id: 'a',
    start: at(0, 0),
    end: at(1, 0),
    isTicked: true,
  })
  // The first has none before it.
  assert.deepEqual(joined(PIECES, 'a'), PIECES)
})

test('a start moves between the starts on either side of it, and leaves each piece something', () => {
  const startOf = (place: Place) =>
    starts(movedTo(PIECES, 'b', place, PLACES))[1]
  assert.deepEqual(startOf(at(0, 500)), [0, 500])
  assert.deepEqual(startOf(at(0, 0)), [0, 300])
  assert.deepEqual(startOf(at(1, 700)), [1, 0])
})

test('a start moved over the end of the piece before takes that end away', () => {
  const ended = endedAt(PIECES, 'a', at(0, 500), PLACES)
  assert.deepEqual(movedTo(ended, 'b', at(0, 300), PLACES).slice(0, 2), [
    { id: 'a', start: at(0, 0), isTicked: true },
    { id: 'b', start: at(0, 300), isTicked: false },
  ])
})

test('an end moves between the start of its piece and that of the next', () => {
  const endOf = (place: Place) => endedAt(PIECES, 'a', place, PLACES)[0]?.end
  assert.deepEqual(endOf(at(0, 300)), at(0, 300))
  assert.deepEqual(endOf(at(0, 0)), at(0, 300))
  assert.deepEqual(endOf(at(1, 300)), at(0, 500))
  assert.deepEqual(
    endedAt(endedAt(PIECES, 'a', at(0, 300), PLACES), 'a', undefined, PLACES),
    PIECES,
  )
})

test('from one place it goes to the next or the last, over the end of a page, and not past the book', () => {
  assert.deepEqual(placeFrom(PLACES, at(0, 700), 1), at(1, 0))
  assert.deepEqual(placeFrom(PLACES, at(1, 0), -1), at(0, 700))
  assert.deepEqual(placeFrom(PLACES, at(1, 700), 1), at(1, 700))
})

test('a piece has its part of each page it is on, to where the next one begins or to its own end', () => {
  const parts = partsOfPieces(endedAt(PIECES, 'c', at(1, 700), PLACES), PAGES)
  assert.deepEqual(parts, [
    [{ page: 0, top: 0, bottom: 700 }],
    [
      { page: 0, top: 700, bottom: 1000 },
      { page: 1, top: 0, bottom: 300 },
    ],
    [{ page: 1, top: 300, bottom: 700 }],
  ])
})

test('what is between two places runs over every page between them, and from the book’s top or to its foot with one of them', () => {
  const pages = [...PAGES, ...PAGES]
  assert.deepEqual(partsBetween(at(0, 700), at(2, 300), pages), [
    { page: 0, top: 700, bottom: 1000 },
    { page: 1, top: 0, bottom: 1000 },
    { page: 2, top: 0, bottom: 300 },
  ])
  assert.deepEqual(partsBetween(undefined, at(1, 0), pages), [
    { page: 0, top: 0, bottom: 1000 },
  ])
  assert.deepEqual(partsBetween(at(3, 500), undefined, pages), [
    { page: 3, top: 500, bottom: 1000 },
  ])
})

function namesOf(...typed: (string | undefined)[]): string[] {
  return namesIn(typed.map((one) => (one === undefined ? {} : { typed: one })))
}

test('pieces are numbered from 1, and go on from a number that is typed', () => {
  assert.deepEqual(namesOf(undefined, undefined, '14', undefined), [
    'No. 1',
    'No. 2',
    'No. 14',
    'No. 15',
  ])
  assert.deepEqual(namesOf('No. 12', '16a', undefined), [
    'No. 12',
    'No. 16a',
    'No. 17',
  ])
})

test('a name that only begins with a number stays as it is typed, and is not counted', () => {
  assert.deepEqual(namesOf('24 Preludes', undefined, '2nd Minuet', undefined), [
    '24 Preludes',
    'No. 1',
    '2nd Minuet',
    'No. 2',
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
