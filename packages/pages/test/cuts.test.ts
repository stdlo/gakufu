import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  cutOver,
  cutsFrom,
  cutUnder,
  isWhole,
  partsOfCuts,
  titlesOf,
} from '../src/cuts.ts'

const PAGES = [{ height: 1000 }, { height: 1000 }, { height: 1000 }]

test('a piece goes on to where the next one starts, over the pages between', () => {
  const parts = partsOfCuts(
    [
      { start: { page: 0, y: 0 } },
      { start: { page: 0, y: 400 } },
      { start: { page: 2, y: 300 } },
    ],
    PAGES,
  )
  assert.deepEqual(parts, [
    [{ page: 0, top: 0, bottom: 400 }],
    [
      { page: 0, top: 400, bottom: 1000 },
      { page: 1, top: 0, bottom: 1000 },
      { page: 2, top: 0, bottom: 300 },
    ],
    [{ page: 2, top: 300, bottom: 1000 }],
  ])
})

test('a piece that is said to end sooner ends there', () => {
  const parts = partsOfCuts(
    [
      { start: { page: 0, y: 100 }, end: { page: 0, y: 500 } },
      { start: { page: 1, y: 0 } },
    ],
    PAGES,
  )
  assert.deepEqual(parts[0], [{ page: 0, top: 100, bottom: 500 }])
})

test('an end after the next start is that start', () => {
  const parts = partsOfCuts(
    [
      { start: { page: 0, y: 100 }, end: { page: 2, y: 500 } },
      { start: { page: 0, y: 600 } },
    ],
    PAGES,
  )
  assert.deepEqual(parts[0], [{ page: 0, top: 100, bottom: 600 }])
})

test('a piece that ends at a page’s foot has nothing of the next page', () => {
  const parts = partsOfCuts(
    [{ start: { page: 0, y: 100 } }, { start: { page: 1, y: 0 } }],
    PAGES,
  )
  assert.deepEqual(parts[0], [{ page: 0, top: 100, bottom: 1000 }])
})

test('the pieces of a book are read back as the cuts they were made by', () => {
  const cuts = [
    { id: 'a', title: 'One', start: { page: 0, y: 0 } },
    {
      id: 'b',
      title: 'Two',
      start: { page: 0, y: 400 },
      end: { page: 1, y: 200 },
    },
    { id: 'c', title: 'Three', start: { page: 2, y: 0 } },
  ]
  const parts = partsOfCuts(cuts, PAGES)
  const pieces = cuts.map(({ id, title }, index) => ({
    id,
    title,
    parts: parts[index] ?? [],
  }))
  assert.deepEqual(cutsFrom(pieces.toReversed(), PAGES), cuts)
})

test('numbers count up, and on from one that is typed', () => {
  const start = { page: 0, y: 0 }
  assert.deepEqual(
    titlesOf(
      [
        { start },
        { start },
        { start, title: 'Finger book, No. 16' },
        { start },
      ],
      'Finger book',
    ),
    [
      'Finger book, No. 1',
      'Finger book, No. 2',
      'Finger book, No. 16',
      'Finger book, No. 17',
    ],
  )
})

test('a title with no number is not counted, and a book may have no name', () => {
  const start = { page: 0, y: 0 }
  assert.deepEqual(
    titlesOf([{ start }, { start, title: 'Rest' }, { start }], ''),
    ['No. 1', 'Rest', 'No. 2'],
  )
})

test('all of every page is the whole book', () => {
  const book = {
    pages: PAGES.map((page) => ({
      ...page,
      number: 1,
      width: 1,
      frame: { left: 0, top: 0, right: 1, bottom: 1 },
    })),
  }
  const whole = PAGES.map((_, page) => ({ page, top: 0, bottom: 1000 }))
  assert.equal(isWhole(whole, book), true)
  assert.equal(isWhole(whole.slice(1), book), false)
  assert.equal(
    isWhole([...whole.slice(0, 2), { page: 2, top: 0, bottom: 900 }], book),
    false,
  )
})

// Rows of a page with something on those that are named.
function rowsWith(...marked: [number, number][]): boolean[] {
  return Array.from(
    { length: 1000 },
    (_, row) => !marked.some(([from, to]) => row >= from && row < to),
  )
}

test('a cut is made in the empty paper over what was pressed', () => {
  const rows = rowsWith([100, 180], [240, 320])
  assert.equal(cutOver(rows, 280), 210)
  assert.equal(cutOver(rows, 200), 191)
})

test('over the first thing on a page, the cut is at the page’s top', () => {
  assert.equal(cutOver(rowsWith([100, 180]), 140), 0)
  assert.equal(cutOver(rowsWith([100, 180]), 40), 0)
})

test('with no empty paper near, the cut is where it was pressed', () => {
  assert.equal(cutOver(rowsWith([100, 600]), 500), 500)
})

test('an end is made in the empty paper under what was pressed', () => {
  const rows = rowsWith([100, 180], [240, 320])
  assert.equal(cutUnder(rows, 150), 210)
  assert.equal(cutUnder(rows, 280), 1000)
})
