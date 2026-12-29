import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pagesIn } from '../src/index.ts'

test('nothing typed is every page', () => {
  assert.deepEqual(pagesIn('', 3), [1, 2, 3])
  assert.deepEqual(pagesIn('  ', 1), [1])
})

test('numbers and ranges are the pages they name, in the order typed and each once', () => {
  assert.deepEqual(pagesIn('2 4-6', 6), [2, 4, 5, 6])
  assert.deepEqual(pagesIn(' 3  1 ', 3), [3, 1])
  assert.deepEqual(pagesIn('1-3 2 3-4', 4), [1, 2, 3, 4])
  assert.deepEqual(pagesIn('5-5', 5), [5])
})

test('a page the file doesn’t have, a range that runs backwards, and anything else typed name no pages', () => {
  assert.equal(pagesIn('4', 3), undefined)
  assert.equal(pagesIn('0', 3), undefined)
  assert.equal(pagesIn('2-7', 6), undefined)
  assert.equal(pagesIn('3-2', 6), undefined)
  assert.equal(pagesIn('2,4', 6), undefined)
  assert.equal(pagesIn('two', 6), undefined)
  assert.equal(pagesIn('1-', 6), undefined)
  assert.equal(pagesIn('-2', 6), undefined)
})
