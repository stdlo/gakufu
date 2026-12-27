// Ties between two voices of a staff.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { newScore, performScore, type Event, type Score } from '../src/index.ts'

function half(step: 'C' | 'D', tieToNext = false): Event {
  return {
    duration: { base: 'half', dots: 0 },
    notes: [{ step, alter: 0, octave: 4, ...(tieToNext && { tieToNext }) }],
  }
}

function twoVoices(upper: Event[], lower: Event[]): Score {
  const score = newScore({
    id: 'test',
    title: 'Test',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 1,
  })
  const measure = score.parts[0]?.staves[0]?.measures[0]
  assert.ok(measure)
  measure.voices = [{ events: upper }, { events: lower }]
  return score
}

function heard(score: Score): number[][] {
  return performScore(score).notes.map((n) => [
    n.midi,
    n.start,
    n.length,
    n.source.voice,
  ])
}

test('a tie goes on into another voice that has its note', () => {
  const score = twoVoices([half('D'), half('C')], [half('C', true), half('D')])
  assert.deepEqual(heard(score), [
    [62, 0, 1, 0],
    [60, 0, 2, 1],
    [62, 1, 1, 1],
  ])
})

test('a tie stays in its own voice when both voices have its note', () => {
  const score = twoVoices([half('D'), half('C')], [half('C', true), half('C')])
  assert.deepEqual(heard(score), [
    [62, 0, 1, 0],
    [60, 0, 2, 1],
    [60, 1, 1, 0],
  ])
})
