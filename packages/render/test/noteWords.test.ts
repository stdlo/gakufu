import assert from 'node:assert/strict'
import { test } from 'node:test'
import { levelsOf, type Reach } from '../src/noteWords.ts'

// A line of words at the first event of a measure, which starts at one place at
// the least and ends at another at the most.
function line(
  offset: number,
  least: number,
  most: number,
  width: number,
): Reach {
  return { offset, voice: 0, event: 0, least, most, width, isKept: false }
}

const PAGE = 1000

test('a line of words runs on over the next measure on the first row, and words it reaches stand on the second', () => {
  const long = line(0, 80, 360, 250)
  const clear = line(2, 400, 580, 150)
  assert.deepEqual(levelsOf([long, clear], [1, 1], PAGE), [0, 0])
  const reached = line(1, 300, 480, 150)
  assert.deepEqual(levelsOf([long, reached], [1, 1], PAGE), [0, 1])
  // The row is free again after the words that were in the way.
  const after = line(2, 500, 680, 150)
  assert.deepEqual(levelsOf([long, reached, after], [1, 1, 1], PAGE), [0, 1, 0])
})

test('short words are on one row with what follows them in their voice, since the notes keep them apart, but not with another voice’s', () => {
  const short = { ...line(0, 80, 150, 40), isKept: true }
  const next = { ...line(0, 50, 390, 90), event: 2 }
  assert.deepEqual(levelsOf([short, next], [1, 1], PAGE), [0, 0])
  const other = { ...next, voice: 1 }
  assert.deepEqual(levelsOf([short, other], [1, 1], PAGE), [0, 1])
})

test('words that would run off the page end at its edge, on a row of their own where others are there', () => {
  const long = line(5, 850, 1140, 260)
  const there = line(4, 700, 830, 100)
  assert.deepEqual(levelsOf([there, long], [1, 1], PAGE), [0, 1])
  const earlier = line(3, 500, 630, 100)
  assert.deepEqual(levelsOf([earlier, long], [1, 1], PAGE), [0, 0])
})

test('words in two rows stand past all the rows of words they would meet', () => {
  const one = line(0, 80, 360, 250)
  const two = line(1, 200, 480, 250)
  const three = { ...line(1, 150, 1250, 900), voice: 1 }
  assert.deepEqual(levelsOf([one, two, three], [2, 1, 2], PAGE), [0, 2, 3])
})
