import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Needle } from '../src/needle.ts'

const LOW_E = 82.41

// A needle that has been shown a pitch a few times over.
function needleOn(hertz: number): Needle {
  const needle = new Needle()
  for (const time of [0, 0.04, 0.08, 0.12]) {
    needle.show({ hertz, isNew: time === 0 }, time)
  }
  return needle
}

test('a note is shown once it is heard twice', () => {
  const needle = new Needle()
  assert.equal(needle.show({ hertz: 110, isNew: true }, 0), undefined)
  assert.deepEqual(needle.show({ hertz: 110.2, isNew: false }, 0.04), {
    hertz: 110.2,
    isSounding: true,
  })
})

test('one pitch that is an octave off moves nothing', () => {
  const needle = needleOn(LOW_E)
  const shown = needle.show({ hertz: 2 * LOW_E, isNew: true }, 0.16)
  assert.equal(shown?.hertz, LOW_E)
  assert.equal(needle.show({ hertz: LOW_E, isNew: true }, 0.2)?.hertz, LOW_E)
})

test('it follows a string that is tuned', () => {
  const needle = needleOn(108)
  let shown
  for (let step = 1; step <= 40; step += 1) {
    const hertz = 108 + step * 0.05
    shown = needle.show({ hertz, isNew: false }, 0.12 + step * 0.04)
  }
  assert.equal(shown?.hertz, 109.9)
})

test('what was heard last stays a while after the string has died away', () => {
  const needle = needleOn(LOW_E)
  assert.deepEqual(needle.show(undefined, 3), {
    hertz: LOW_E,
    isSounding: false,
  })
  assert.equal(needle.show(undefined, 5), undefined)
})

test('nothing of it is left once it is cleared', () => {
  const needle = needleOn(LOW_E)
  needle.clear()
  assert.equal(needle.show(undefined, 0.2), undefined)
})
