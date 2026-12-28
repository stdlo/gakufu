// What runs into a measure from the measures before it.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { newScore, type Event, type Score } from '@gakufu/core'
import { runningAt } from '../src/spans.ts'

const QUARTER = { base: 'quarter', dots: 0 } as const

// A piano score of four measures whose right hand has one event in each,
// with these fields.
function scoreWith(marks: Partial<Event>[]): Score {
  const score = newScore({
    id: 'spans',
    title: 'Spans',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: marks.length,
  })
  const [piano] = score.parts
  const [right, left] = piano?.staves ?? []
  if (!piano || !right || !left) throw new Error('No piano')
  const measures = right.measures.map((measure, index) => ({
    ...measure,
    voices: [{ events: [{ duration: QUARTER, notes: [], ...marks[index] }] }],
  }))
  return { ...score, parts: [{ ...piano, staves: [{ measures }, left] }] }
}

test('a hairpin runs into every measure from the one after its start to the one with its end', () => {
  const running = runningAt(
    scoreWith([{}, { hairpinStart: 'crescendo' }, {}, { hairpinEnd: true }]),
  )
  assert.equal(running[1], running[0])
  assert.notEqual(running[2], running[0])
  assert.equal(running[3], running[2])
})

test('a pedal and a hairpin running into a measure are told apart, and so are the two hairpins', () => {
  const into = (mark: Partial<Event>) => runningAt(scoreWith([mark, {}]))[1]
  assert.notEqual(into({ pedalStart: true }), into({}))
  assert.notEqual(
    into({ pedalStart: true }),
    into({ hairpinStart: 'crescendo' }),
  )
  assert.notEqual(
    into({ hairpinStart: 'diminuendo' }),
    into({ hairpinStart: 'crescendo' }),
  )
})

test('nothing runs on from an event that ends a run, though it starts another', () => {
  const running = runningAt(
    scoreWith([{ pedalStart: true }, { pedalEnd: true, pedalStart: true }, {}]),
  )
  assert.notEqual(running[1], running[0])
  assert.equal(running[2], running[0])
})
