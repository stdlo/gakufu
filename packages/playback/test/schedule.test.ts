import assert from 'node:assert/strict'
import { test } from 'node:test'
import { performScore, odeToJoy, type PerformedNote } from '@gakufu/core'
import {
  bentAt,
  bentBy,
  notesStarting,
  notesUnderWay,
  positionAt,
  timeAt,
  type Anchor,
} from '../src/schedule.ts'

// Ode to Joy at 120: a melody note every half second over a chord that
// lasts two.
const score = odeToJoy()
delete score.measures[0]?.tempo
const ode = performScore(score)

function heard(notes: PerformedNote[]): number[][] {
  return notes.map((n) => [n.midi, n.start])
}

test('a window takes the notes at its start and leaves those at its end', () => {
  assert.deepEqual(heard(notesStarting(ode, 0.5, 1.5)), [
    [64, 0.5],
    [65, 1],
  ])
})

test('windows side by side take every note once', () => {
  const first = notesStarting(ode, 0, 16)
  const second = notesStarting(ode, 16, 32)
  assert.equal(first.length, 57)
  assert.equal(second.length, 59)
  assert.equal(ode.notes.length, 116)
})

test('playing from inside a chord picks up the notes it still holds', () => {
  assert.deepEqual(heard(notesUnderWay(ode, 1)), [
    [48, 0],
    [52, 0],
    [55, 0],
  ])
})

test('a note that ends where playing starts is not picked up', () => {
  assert.deepEqual(notesUnderWay(ode, 2), [])
  assert.deepEqual(notesUnderWay(ode, 1.999), [])
})

test('at half speed the position moves half as fast as the clock', () => {
  const anchor: Anchor = { position: 4, time: 10, tempoScale: 0.5 }
  assert.equal(positionAt(anchor, 12), 5)
  assert.equal(timeAt(anchor, 5), 12)
})

test('the position waits until playback begins', () => {
  const anchor: Anchor = { position: 4, time: 10, tempoScale: 1 }
  assert.equal(positionAt(anchor, 9), 4)
})

test('playing from inside a pedal picks up the notes it still holds', () => {
  const note: PerformedNote = {
    start: 0,
    length: 0.5,
    midi: 60,
    instrument: 'piano',
    source: { part: 0, staff: 0, measure: 0, voice: 0, event: 0 },
  }
  const pedalled = { ...ode, notes: [{ ...note, sounds: 2 }] }
  assert.deepEqual(heard(notesUnderWay(pedalled, 1.5)), [[60, 0]])
  assert.deepEqual(notesUnderWay({ ...ode, notes: [note] }, 1.5), [])
  assert.deepEqual(notesUnderWay(pedalled, 2), [])
})

test('a pitch goes in a straight line through each of its moves, and at once where a move takes no time', () => {
  const note: PerformedNote = {
    start: 1,
    length: 3,
    midi: 60,
    instrument: 'guitar',
    source: { part: 0, staff: 0, measure: 0, voice: 0, event: 0 },
    moves: [
      { from: 2, to: 2, midi: 62 },
      { from: 3, to: 3.5, midi: 65 },
    ],
  }
  // Half speed: a second of the performance is two on the clock.
  // The round before it lasts four seconds.
  const bends = bentBy(note, { position: 4, time: 10, tempoScale: 0.5 }, 4)
  assert.deepEqual(bends, [
    { from: 14, to: 14, by: 2 },
    { from: 16, to: 17, by: 5 },
  ])
  assert.deepEqual(
    [12, 13.9, 14, 16, 16.5, 17, 20].map((time) => bentAt(bends, time)),
    [0, 0, 2, 2, 3.5, 5, 5],
  )
})
