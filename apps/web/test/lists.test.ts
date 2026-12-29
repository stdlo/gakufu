// A list of scores: making one, ordering it, and what it shows of a score
// that was deleted.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  newList,
  placeOf,
  scoresOf,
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
