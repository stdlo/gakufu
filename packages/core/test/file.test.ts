import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  guitarStudy,
  odeToJoy,
  scoreFromFile,
  ScoreFileError,
  scoreToFile,
  setLyric,
  setMeasureMeta,
  toggleSlur,
} from '../src/index.ts'

test('a score saved to a file opens the same, under the id it is given', () => {
  const first = { part: 0, staff: 0, measure: 0, voice: 0, event: 0 }
  const marked = setMeasureMeta(
    toggleSlur(setLyric(odeToJoy(), first, 1, 'Joy-'), first, {
      ...first,
      event: 2,
    }),
    7,
    { repeatEnd: true, ending: [1] },
  )
  const opened = scoreFromFile(scoreToFile(marked), 'a-new-id')
  assert.deepEqual(opened, { ...marked, id: 'a-new-id' })
})

test('a guitar score keeps its tuning, its tablature, and every fret', () => {
  const study = guitarStudy()
  const opened = scoreFromFile(scoreToFile(study), study.id)
  assert.deepEqual(opened, study)
})

test('a file that is not a Gakufu file is refused in plain words', () => {
  for (const text of ['<score-partwise/>', '{"score": {}}', '[1, 2]', '']) {
    assert.throws(() => scoreFromFile(text, 'id'), {
      name: 'Error',
      message: 'This is not a Gakufu file.',
    })
  }
  assert.throws(() => scoreFromFile('nonsense', 'id'), ScoreFileError)
})

test('a file from a newer Gakufu is refused, not half-read', () => {
  const newer = JSON.stringify({
    format: 'gakufu',
    score: { ...odeToJoy(), schemaVersion: 2 },
  })
  assert.throws(() => scoreFromFile(newer, 'id'), {
    message: 'This file was saved by a newer Gakufu than this one can open.',
  })
})

test('a file whose score would break the editor is refused as damaged', () => {
  const score = odeToJoy()
  const damaged = [
    { ...score, measures: score.measures.slice(1) },
    { ...score, parts: [] },
    {
      ...score,
      measures: score.measures.map((meta) => ({
        ...meta,
        time: { beats: 4, beatType: 3 },
      })),
    },
    {
      ...score,
      parts: [{ ...score.parts[0], instrument: 'kazoo' }],
    },
  ]
  for (const broken of damaged) {
    const text = JSON.stringify({ format: 'gakufu', score: broken })
    assert.throws(() => scoreFromFile(text, 'id'), {
      message: 'This Gakufu file is damaged.',
    })
  }
})
