import assert from 'node:assert/strict'
import { test } from 'node:test'
import { odeToJoy, scoreFromFile, scoreToFile } from '@gakufu/core'
import { pieceFromFile, pieceToFile } from '../src/pieceFile.ts'

const SCORE = { ...odeToJoy(), id: 'made by the script' }
const BOX = { measure: 0, left: 1, top: 2, right: 30, bottom: 40 }
const ORIGINAL = {
  // Longer than what is turned into text at once.
  pages: [Uint8Array.from({ length: 70_000 }, (_, at) => at % 256)],
  layout: {
    pages: [{ width: 50, height: 60, measures: [{ ...BOX, confidence: 0.4 }] }],
  },
}

test('a piece comes back from its file with its id, its pages, and where its measures are on them', () => {
  assert.deepEqual(pieceFromFile(pieceToFile(SCORE, ORIGINAL)), {
    score: SCORE,
    original: ORIGINAL,
  })
})

test('a piece’s file opens as a score where its pages are not looked for, and a file with no pages as a piece without', () => {
  const file = pieceToFile(SCORE, ORIGINAL)
  assert.deepEqual(scoreFromFile(file, SCORE.id), SCORE)
  assert.deepEqual(pieceFromFile(scoreToFile(SCORE)), { score: SCORE })
})

test('pages whose measures’ places are not whole are left out, and the score opens', () => {
  const file = pieceToFile(SCORE, ORIGINAL)
  for (const [whole, broken] of [
    ['"left":1', '"left":"1"'],
    ['"width":50', '"width":null'],
    ['"layout":{"pages":[', '"layout":{"pages":[],"others":['],
  ] as const) {
    assert.ok(file.includes(whole))
    assert.deepEqual(pieceFromFile(file.replace(whole, broken)), {
      score: SCORE,
    })
  }
})
