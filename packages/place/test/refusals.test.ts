// The rule by which nothing that a place refuses is asked of it without end.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Refusals } from '../src/refusals.ts'

const MINUTE = 60_000
const HOUR = 60 * MINUTE

test('what was refused waits a minute, then twice as long each time it is refused again, up to an hour', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 0 })
  const refusals = new Refusals()
  const waits: number[] = []
  for (let time = 0; time < 8; time += 1) {
    refusals.note('a', 'as it was', new Error('No'))
    let waited = 0
    while (refusals.isWaiting('a', 'as it was')) {
      t.mock.timers.tick(MINUTE)
      waited += 1
    }
    waits.push(waited)
  }
  assert.deepEqual(waits, [1, 2, 4, 8, 16, 32, 60, 60])
})

test('a day of being refused is a request an hour, and not one more', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 0 })
  const refusals = new Refusals()
  let asked = 0
  for (let minute = 0; minute < 24 * 60; minute += 1) {
    if (!refusals.isWaiting('a', '')) {
      asked += 1
      refusals.note('a', '', new Error('No'))
    }
    t.mock.timers.tick(MINUTE)
  }
  // Six in the first hour, as the waits grow, and one in each after that.
  assert.equal(asked, 29)
})

test('what its owner changed since, another, and what was let go are asked for at once, and why the rest was refused stays known', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 0 })
  const refusals = new Refusals()
  const why = new Error('Too large')
  refusals.note('a', '1', why)
  refusals.note('b', '1', why)
  assert.equal(refusals.isWaiting('a', '2'), false)
  assert.equal(refusals.whyOf('a', '2'), undefined)
  assert.equal(refusals.isWaiting('c', '1'), false)
  t.mock.timers.tick(HOUR)
  assert.equal(refusals.isWaiting('a', '1'), false)
  assert.equal(refusals.whyOf('a', '1'), why)
  refusals.forget('a')
  assert.equal(refusals.whyOf('a', '1'), undefined)
  assert.equal(refusals.whyOf('b', '1'), why)
  refusals.clear()
  assert.equal(refusals.whyOf('b', '1'), undefined)
})

test('what is of no use as it is is not asked for until it has changed, though the waits of the rest are ended', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 0 })
  const refusals = new Refusals()
  const why = new Error('From a newer Gakufu')
  refusals.leave('a', '1', why)
  refusals.note('b', '1', new Error('No room'))
  t.mock.timers.tick(30 * 24 * HOUR)
  refusals.note('b', '1', new Error('No room'))
  refusals.endWaits()
  assert.equal(refusals.isWaiting('b', '1'), false)
  assert.equal(refusals.isWaiting('a', '1'), true)
  assert.equal(refusals.whyOf('a', '1'), why)
  assert.equal(refusals.isWaiting('a', '2'), false)
  refusals.clear()
  assert.equal(refusals.isWaiting('a', '1'), false)
})

test('a clock that was set back makes no wait longer', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 10 * HOUR })
  const refusals = new Refusals()
  refusals.note('a', '', new Error('No'))
  t.mock.timers.setTime(0)
  assert.equal(refusals.isWaiting('a', ''), false)
})
