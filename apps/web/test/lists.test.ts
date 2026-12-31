// A list of scores: making one, ordering it, what it shows of a score that was
// deleted, and what a book is besides.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  nameIn,
  newList,
  placeOf,
  retitled,
  scoresOf,
  withMade,
  withoutGone,
  withoutScore,
  withScore,
  withScoreAt,
  type ScoreList,
} from '../src/lists.ts'

const LESSON: ScoreList = {
  id: 'lesson',
  name: 'Lesson',
  scores: ['minuet', 'scales', 'etude', 'waltz'],
}

const LIBRARY = [
  { id: 'waltz', title: 'Waltz' },
  { id: 'etude', title: 'Étude' },
  { id: 'minuet', title: 'Minuet' },
  { id: 'scales', title: 'Scales' },
  { id: 'march', title: 'March' },
]

test('a new list has its name and no scores', () => {
  assert.deepEqual(newList('a1', 'Lesson'), {
    id: 'a1',
    name: 'Lesson',
    scores: [],
  })
})

test('a score is added at the end, and only once', () => {
  const one = withScore(newList('a1', 'Lesson'), 'minuet')
  const two = withScore(one, 'scales')
  assert.deepEqual(two.scores, ['minuet', 'scales'])
  assert.deepEqual(withScore(two, 'minuet').scores, ['minuet', 'scales'])
})

test('a score is taken out and the others keep their order', () => {
  assert.deepEqual(withoutScore(LESSON, 'scales').scores, [
    'minuet',
    'etude',
    'waltz',
  ])
})

test('a score moved down goes after the one it is moved to', () => {
  assert.deepEqual(withScoreAt(LESSON, 'minuet', 'etude').scores, [
    'scales',
    'etude',
    'minuet',
    'waltz',
  ])
})

test('a score moved up goes before the one it is moved to', () => {
  assert.deepEqual(withScoreAt(LESSON, 'waltz', 'scales').scores, [
    'minuet',
    'waltz',
    'scales',
    'etude',
  ])
})

test('a move to a score the list lacks leaves it as it is', () => {
  assert.equal(withScoreAt(LESSON, 'minuet', 'march'), LESSON)
  assert.equal(withScoreAt(LESSON, 'march', 'minuet'), LESSON)
})

test('a list’s scores are the library’s, in the list’s order', () => {
  assert.deepEqual(
    scoresOf(LESSON, LIBRARY).map(({ title }) => title),
    ['Minuet', 'Scales', 'Étude', 'Waltz'],
  )
})

test('a deleted score is skipped, and so is one the library no longer has', () => {
  const library = [
    { id: 'waltz', title: 'Waltz' },
    { id: 'scales', title: 'Scales', deleted: 1_700_000_000_000 },
    { id: 'minuet', title: 'Minuet' },
  ]
  const left = scoresOf(LESSON, library)
  assert.deepEqual(
    left.map(({ title }) => title),
    ['Minuet', 'Waltz'],
  )
  // The list still names both, so one that is put back has its place again.
  assert.deepEqual(placeOf(left, 'waltz'), {
    number: 2,
    count: 2,
    previous: { id: 'minuet', title: 'Minuet' },
    next: undefined,
  })
})

test('a score’s place is its number, with the scores on either side', () => {
  const scores = scoresOf(LESSON, LIBRARY)
  assert.deepEqual(placeOf(scores, 'scales'), {
    number: 2,
    count: 4,
    previous: { id: 'minuet', title: 'Minuet' },
    next: { id: 'etude', title: 'Étude' },
  })
  assert.equal(placeOf(scores, 'minuet')?.previous, undefined)
  assert.equal(placeOf(scores, 'march'), undefined)
})

const BOOK: ScoreList = {
  id: 'studies',
  name: 'Studies',
  scores: ['no1', 'no2', 'minuet'],
  book: { pieces: ['no1', 'no2'], whole: 'all' },
}

test('what is gone for good leaves a list and a book, and a list without it is untouched', () => {
  assert.equal(withoutGone(LESSON, new Set(['march'])), LESSON)
  assert.deepEqual(withoutGone(LESSON, new Set(['scales', 'waltz'])), {
    ...LESSON,
    scores: ['minuet', 'etude'],
  })
  assert.deepEqual(withoutGone(BOOK, new Set(['no1', 'all'])), {
    ...BOOK,
    scores: ['no2', 'minuet'],
    book: { pieces: ['no2'] },
  })
})

test('a book whose own scores are gone is a list of what was put in it, or nothing', () => {
  const gone = new Set(['no1', 'no2', 'all'])
  assert.deepEqual(withoutGone(BOOK, gone), {
    id: 'studies',
    name: 'Studies',
    scores: ['minuet'],
  })
  const own = { ...BOOK, scores: ['no1', 'no2'] }
  assert.equal(withoutGone(own, gone), undefined)
})

test('a book keeps what else is known of it when a piece is gone, and is gone with the last score in it', () => {
  const list: ScoreList = {
    ...BOOK,
    scores: ['no1', 'no2'],
    book: { pieces: ['no1', 'no2', 'out'], isNamed: true },
  }
  assert.deepEqual(withoutGone(list, new Set(['no1'])), {
    ...list,
    scores: ['no2'],
    book: { pieces: ['no2', 'out'], isNamed: true },
  })
  assert.equal(withoutGone(list, new Set(['no1', 'no2'])), undefined)
})

test('what is made of a piece of a book stands after it there, and of any other score nowhere', () => {
  assert.deepEqual(withMade(BOOK, 'no1', 'copy'), {
    ...BOOK,
    scores: ['no1', 'copy', 'no2', 'minuet'],
    book: { pieces: ['no1', 'no2', 'copy'], whole: 'all' },
  })
  assert.equal(withMade(BOOK, 'minuet', 'copy'), BOOK)
  assert.equal(withMade(LESSON, 'minuet', 'copy'), LESSON)
})

test('a piece is called in its book by what its own name adds to the book’s', () => {
  assert.equal(nameIn('Studies', 'Studies, No. 3'), 'No. 3')
  assert.equal(nameIn('Studies', 'Copy of Studies, No. 3'), 'Copy of No. 3')
  assert.equal(nameIn('Studies', 'Studies, '), 'Studies, ')
  assert.equal(nameIn('Studies', 'Minuet'), 'Minuet')
})

test('a piece has the new name of its book, and a name of its own stays', () => {
  assert.equal(retitled('Studies, No. 3', 'Studies', 'Lesson'), 'Lesson, No. 3')
  assert.equal(retitled('Studies', 'Studies', 'Lesson'), 'Lesson')
  assert.equal(retitled('Minuet', 'Studies', 'Lesson'), 'Minuet')
  assert.equal(
    retitled('Copy of Studies, No. 3', 'Studies', 'A $& B'),
    'Copy of A $& B, No. 3',
  )
})
