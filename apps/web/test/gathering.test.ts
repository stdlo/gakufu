// Books from before the library showed each as one row, found among its lists.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { booksToGather, booksToGatherAgain } from '../src/book/gathering.ts'
import type { StoredBook } from '../src/db.ts'
import type { ScoreList } from '../src/lists.ts'
import type { Listed, StoredPiece } from '../src/stored.ts'

// A book of pages that was cut into two pieces, with a score of all its pages.
const BOOK: StoredBook = {
  id: 'studies',
  name: 'Studies',
  from: 'photos',
  pages: [],
  original: 0,
  cutting: {
    name: 'Studies',
    pieces: ['no1', 'no2'].map((score) => ({
      id: `cut-${score}`,
      isTicked: true,
      score,
      start: { page: 0, y: 0 },
    })),
  },
}
const WHOLE: StoredPiece = {
  id: 'all',
  title: 'Studies',
  updated: 1,
  written: 'w',
  pages: 2,
  piece: { id: 'all', title: 'Studies', composer: '', book: 'studies' },
}
const LIST: ScoreList = {
  id: 'studies',
  name: 'Studies',
  scores: ['no1', 'no2'],
}

function read(id: string, title: string): Listed {
  return { id, title, updated: 1, instruments: ['piano'], measures: 8 }
}

const NOTHING = {
  lists: [],
  books: [],
  pieces: [],
  listed: [],
  fromPages: new Set<string>(),
}

test('a book’s list becomes the book, with the name, the order, and the scores a person gave it', () => {
  const list = { ...LIST, name: 'Lesson', scores: ['no2', 'minuet'] }
  const found = booksToGather({
    ...NOTHING,
    lists: [list],
    books: [BOOK],
    pieces: [WHOLE],
  })
  assert.deepEqual(found, [
    {
      ...list,
      book: {
        pieces: ['no1', 'no2'],
        whole: 'all',
        titled: 'Studies',
        isNamed: true,
      },
    },
  ])
})

test('a book’s scores are named after it as it was last kept, and those only read into notes as it was cut', () => {
  const cutting = { name: 'Etudes', pieces: BOOK.cutting?.pieces ?? [] }
  const named = (book: StoredBook) =>
    booksToGather({ ...NOTHING, books: [book] }).map(({ name }) => name)
  assert.deepEqual(named({ ...BOOK, cutting }), ['Studies'])
  assert.deepEqual(named({ ...BOOK, cutting, begun: 1 }), ['Etudes'])
})

test('a book that an older app stored as a plain list is the book again, and no other list or book is made one', () => {
  const lesson = { id: 'lesson', name: 'Lesson', scores: ['a', 'b'] }
  const found = booksToGatherAgain({
    ...NOTHING,
    lists: [LIST, lesson],
    books: [BOOK, { ...BOOK, id: 'without a list' }],
    listed: [read('a', 'Lesson, No. 1'), read('b', 'Lesson, No. 2')],
    fromPages: new Set(['a', 'b']),
  })
  assert.deepEqual(found, [{ ...LIST, book: { pieces: ['no1', 'no2'] } }])
})

test('a book whose list was deleted has one again', () => {
  const found = booksToGather({ ...NOTHING, books: [BOOK] })
  assert.deepEqual(found, [{ ...LIST, book: { pieces: ['no1', 'no2'] } }])
})

test('a book that is one already is left as it is', () => {
  const lists = [{ ...LIST, book: { pieces: ['no1', 'no2'] } }]
  assert.deepEqual(booksToGather({ ...NOTHING, lists, books: [BOOK] }), [])
})

test('a list of what was read of a book is that book, by a guess, and a list of a person’s own is not one', () => {
  const lesson = { id: 'lesson', name: 'Lesson', scores: ['no1', 'minuet'] }
  const found = booksToGather({
    ...NOTHING,
    lists: [{ ...LIST, scores: ['no1', 'no2', 'minuet'] }, lesson],
    listed: [
      read('no1', 'Studies, No. 1'),
      read('no2', 'Studies, No. 2'),
      read('minuet', 'Minuet'),
    ],
    fromPages: new Set(['no1', 'no2', 'minuet']),
  })
  assert.deepEqual(found, [
    {
      ...LIST,
      scores: ['no1', 'no2', 'minuet'],
      book: { pieces: ['no1', 'no2'], isGuessed: true },
    },
  ])
})

test('a list of the movements a person read one by one stays a list', () => {
  const list = { id: 'list', name: 'Sonatina', scores: ['i', 'ii'] }
  const found = booksToGather({
    ...NOTHING,
    lists: [list],
    listed: [read('i', 'Sonatina, I'), read('ii', 'Sonatina, II')],
    fromPages: new Set(['i', 'ii']),
  })
  assert.deepEqual(found, [])
})

test('scores a person only named after a list were read of no book', () => {
  const listed = [read('no1', 'Studies, No. 1'), read('no2', 'Studies, No. 2')]
  assert.deepEqual(booksToGather({ ...NOTHING, lists: [LIST], listed }), [])
})
