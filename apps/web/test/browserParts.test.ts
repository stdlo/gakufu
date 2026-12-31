// How the browser tests' files are dealt into the parts that GitHub runs.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dealt } from '../../../tools/browser-parts.ts'

test('every file is in one part and no other, and the parts take the same time as nearly as whole files allow', () => {
  // Seventy seconds each.
  const seconds = { a: 60, b: 50, c: 40, d: 30, e: 20, f: 10 }
  assert.deepEqual(dealt(Object.keys(seconds), seconds, 3), [
    ['a', 'f'],
    ['b', 'e'],
    ['c', 'd'],
  ])
})

test('a file that has no time yet is dealt as one that takes as long as the others do on average, and a time of a file that is gone counts for nothing', () => {
  const seconds = { a: 90, b: 30, gone: 500 }
  assert.deepEqual(dealt(['a', 'b', 'new'], seconds, 2), [['a'], ['b', 'new']])
})
