// The list of a book that another device cut or renamed, which is made here from
// what the book says, since lists stay on their device.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { listOfCut } from '../src/book/bookList.ts'
import type { StoredPiece } from '../src/stored.ts'

function bookCut(name: string, scores: string[]) {
  return {
    id: 'studies',
    name,
    cutting: {
      name,
      pieces: scores.map((score) => ({
        id: `cut-${score}`,
        isTicked: true,
        score,
        start: { page: 0, y: 0 },
      })),
    },
  }
}
const UNCUT = { id: 'studies', name: 'Studies' }
const WHOLE: StoredPiece = {
  id: 'all',
  title: 'Studies',
  updated: 1,
  written: 'w',
  pages: 2,
  piece: { id: 'all', title: 'Studies', composer: '', book: 'studies' },
}

test('a book that was cut on another device is one book here, with its pieces in their order and the score of all its pages', () => {
  assert.deepEqual(
    listOfCut(undefined, bookCut('Studies', ['no1', 'no2']), UNCUT, [WHOLE]),
    {
      id: 'studies',
      name: 'Studies',
      scores: ['no1', 'no2'],
      book: { pieces: ['no1', 'no2'], whole: 'all' },
    },
  )
})

test('a piece that another device cut since comes after the one before it, and what was done to the list here stays', () => {
  const list = {
    id: 'studies',
    name: 'Lesson',
    // The first piece was taken out, and a score of another book put in.
    scores: ['minuet', 'no2'],
    book: { pieces: ['no1', 'no2'], titled: 'Studies' },
  }
  assert.deepEqual(
    listOfCut(
      list,
      bookCut('Studies', ['no1', 'no2', 'no3']),
      bookCut('Studies', ['no1', 'no2']),
      [],
    ),
    {
      id: 'studies',
      name: 'Lesson',
      scores: ['minuet', 'no2', 'no3'],
      book: { pieces: ['no1', 'no2', 'no3'], titled: 'Studies' },
    },
  )
})

test('a book that another device renamed has that name here, and one whose list was deleted here stays without', () => {
  const list = {
    id: 'studies',
    name: 'Studies',
    scores: ['no1'],
    book: { pieces: ['no1'] },
  }
  const before = bookCut('Studies', ['no1'])
  const renamed = bookCut('Finger book', ['no1'])
  assert.deepEqual(listOfCut(list, renamed, before, []), {
    ...list,
    name: 'Finger book',
  })
  assert.equal(listOfCut(undefined, renamed, before, []), undefined)
})
