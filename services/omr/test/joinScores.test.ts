import assert from 'node:assert/strict'
import { test } from 'node:test'
import { childrenNamed, descendants, parseXml } from '@gakufu/core'
import { joinScores } from '../src/joinScores.ts'

test('scores for different instruments are not joined', () => {
  const piano = parseXml(
    '<score-partwise><part><measure><attributes><staves>2</staves></attributes></measure></part></score-partwise>',
  )
  const melody = parseXml(
    '<score-partwise><part><measure/></part></score-partwise>',
  )
  assert.throws(() => joinScores([piano, melody]), {
    message:
      'The pages hold pieces for different instruments. Import each piece on its own by choosing its pages.',
  })
})

test('the first measure of each score after the first starts a page', () => {
  const page =
    '<score-partwise><part><measure/><measure/></part></score-partwise>'
  const joined = joinScores([parseXml(page), parseXml(page)])
  assert.deepEqual(
    descendants(joined, 'measure').map((measure) =>
      childrenNamed(measure, 'print').map(({ attributes }) => attributes),
    ),
    [[], [], [{ 'new-page': 'yes' }], []],
  )
})
