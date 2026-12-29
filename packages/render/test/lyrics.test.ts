import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { HeldSyllable } from '@gakufu/core'
import { heldLinesKey } from '../src/lyrics.ts'

test('the same held syllable on another staff, or in another voice, is another line to draw', () => {
  const from = { measure: 0, event: 0 }
  const to = { measure: 5, event: 0 }
  const held: HeldSyllable = {
    lyric: { verse: 1, text: 'oh' },
    from,
    over: [to],
    to,
  }
  const onUpper = heldLinesKey([
    [[held], []],
    [[], []],
  ])
  assert.notEqual(
    heldLinesKey([
      [[], []],
      [[held], []],
    ]),
    onUpper,
  )
  assert.notEqual(
    heldLinesKey([
      [[], [held]],
      [[], []],
    ]),
    onUpper,
  )
  assert.equal(
    heldLinesKey([
      [[{ ...held }], []],
      [[], []],
    ]),
    onUpper,
  )
})
