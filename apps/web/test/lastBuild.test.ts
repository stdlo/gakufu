// What a browser keeps of the builds that ran in it, which says what is new.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { afterRunning, readRan } from '../src/lastBuild.ts'

const FIRST = { at: 100, lastChange: 'first00' }
const SECOND = { at: 200, lastChange: 'second0' }
const THIRD = { at: 300, lastChange: 'third00' }

test('the first build that runs has nothing before it', () => {
  assert.deepEqual(afterRunning(FIRST, undefined), {
    newest: FIRST,
    isOpened: false,
  })
})

test('a newer build is counted from the one that ran before it', () => {
  assert.deepEqual(afterRunning(SECOND, { newest: FIRST, isOpened: false }), {
    newest: SECOND,
    since: FIRST,
    isOpened: false,
  })
})

test('the same build run again keeps what was new, opened or not', () => {
  for (const isOpened of [false, true]) {
    const ran = { newest: SECOND, since: FIRST, isOpened }
    assert.deepEqual(afterRunning(SECOND, ran), ran)
  }
})

test('the next build is counted from the one before it, opened or not', () => {
  for (const isOpened of [false, true]) {
    assert.deepEqual(
      afterRunning(THIRD, { newest: SECOND, since: FIRST, isOpened }),
      { newest: THIRD, since: SECOND, isOpened: false },
    )
  }
})

test('a build that brought no change leaves what was new, opened or not', () => {
  const same = { at: 250, lastChange: SECOND.lastChange }
  for (const isOpened of [false, true]) {
    assert.deepEqual(
      afterRunning(same, { newest: SECOND, since: FIRST, isOpened }),
      { newest: same, since: FIRST, isOpened },
    )
  }
})

test('an older build changes nothing that is kept', () => {
  const ran = { newest: THIRD, since: SECOND, isOpened: false }
  assert.deepEqual(afterRunning(FIRST, ran), ran)
})

test('what is kept is read as it was written, and nothing of another shape is', () => {
  const ran = { newest: SECOND, since: FIRST, isOpened: true }
  assert.deepEqual(readRan(JSON.parse(JSON.stringify(ran))), ran)
  for (const other of [null, 'dev', {}, { newest: { at: '100' } }]) {
    assert.equal(readRan(other), undefined)
  }
})
