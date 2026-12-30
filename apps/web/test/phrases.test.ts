import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Instrument } from '@gakufu/core'
import type { Range } from '@gakufu/soundfont'
import { phraseOf } from '../src/phrases.ts'

function keysPlayed(instrument: Instrument, keys?: Range): number[] {
  return phraseOf(instrument, keys).map(({ midi }) => midi)
}

test('a phrase is moved by the fewest octaves that put it on the keys of a sound', () => {
  const asWritten = [72, 74, 76, 77, 79]
  assert.deepEqual(keysPlayed('recorder'), asWritten)
  assert.deepEqual(keysPlayed('recorder', { from: 0, to: 127 }), asWritten)
  // A bass up to C3, and a piccolo from C6.
  assert.deepEqual(
    keysPlayed('recorder', { from: 28, to: 48 }),
    [36, 38, 40, 41, 43],
  )
  assert.deepEqual(
    keysPlayed('recorder', { from: 84, to: 108 }),
    [84, 86, 88, 89, 91],
  )
})

test('a phrase wider than the keys of a sound is where the most of its notes are on them', () => {
  // The guitar's six strings go over two octaves, and four of them over one.
  assert.deepEqual(
    keysPlayed('guitar', { from: 69, to: 84 }),
    [64, 69, 74, 79, 83, 88],
  )
})
