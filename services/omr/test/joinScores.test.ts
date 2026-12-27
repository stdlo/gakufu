import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseXml } from '@gakufu/core'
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
