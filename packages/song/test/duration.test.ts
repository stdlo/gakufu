import assert from 'node:assert/strict'
import { test } from 'node:test'
import { durationText, durationTimes, durationTyped } from '../src/duration.ts'

test('how long a song takes is written in minutes and seconds', () => {
  assert.equal(durationText(45), '0:45')
  assert.equal(durationText(200), '3:20')
  assert.equal(durationText(3725), '1:02:05')
})

test('a time is typed as minutes and seconds, or as seconds alone', () => {
  assert.equal(durationTyped('3:20'), 200)
  assert.equal(durationTyped(' 200 '), 200)
  assert.equal(durationTyped('1:02:05'), 3725)
  assert.equal(durationTyped('90:00'), 5400)
})

test('what is no time, or one that no song takes, is not taken', () => {
  for (const typed of ['', 'long', '3:7', '3:75', '-3:20', '0:09', '3:00:01'])
    assert.equal(durationTyped(typed), undefined, typed)
})

test('a song goes slower and faster by a second at least, within what a song takes', () => {
  assert.equal(durationTimes(200, 1.1), 220)
  assert.equal(durationTimes(200, 1 / 1.1), 182)
  assert.equal(durationTimes(12, 1.01), 13)
  assert.equal(durationTimes(12, 1 / 1.01), 11)
  assert.equal(durationTimes(10, 1 / 1.1), 10)
  assert.equal(durationTimes(10_800, 1.1), 10_800)
})
