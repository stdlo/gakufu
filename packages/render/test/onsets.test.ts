import assert from 'node:assert/strict'
import { test } from 'node:test'
import { keepingPlaces, type Onset } from '../src/onsets.ts'

// A note or a rest from one time to another, 8 to the left of its place and 8
// to the right.
function onset(tick: number, end: number, hasNote: boolean, x = 0): Onset {
  return { tick, end, x, left: 8, right: 8, hasNote }
}

function placesOf(onsets: Onset[]): number[] {
  return onsets.map(({ x }) => x)
}

const note = (tick: number, end: number, x = 0) => onset(tick, end, true, x)
const rest = (tick: number, end: number, x = 0) => onset(tick, end, false, x)

test('a note put in place of a rest stands where the rest did, and the notes before it where they were', () => {
  const before = {
    start: 0,
    room: 128,
    onsets: [note(0, 2, 8), rest(2, 4, 40), rest(4, 8, 72)],
  }
  const now = [note(0, 2), note(2, 4), rest(4, 8)]
  assert.deepEqual(placesOf(keepingPlaces(now, before, 128)), [8, 40, 72])
})

test('a note between two others goes between them by its time', () => {
  const before = {
    start: 0,
    room: 128,
    onsets: [note(0, 4, 8), note(4, 8, 72)],
  }
  const now = [note(0, 4), note(3, 4), note(4, 8)]
  assert.deepEqual(placesOf(keepingPlaces(now, before, 128)), [8, 56, 80])
})

test('short notes that need more room than their time gives stand clear of each other and move what follows', () => {
  const before = { start: 0, room: 64, onsets: [note(0, 1, 8), rest(1, 8, 15)] }
  const now = [note(0, 1), note(1, 2), rest(2, 8)]
  assert.deepEqual(placesOf(keepingPlaces(now, before, 64)), [8, 32, 56])
})

test('the last of a run of short notes stays with the run in a measure that has become much wider', () => {
  const before = {
    start: 0,
    room: 100,
    onsets: [note(0, 1, 8), note(1, 2, 32), rest(2, 3, 56)],
  }
  const now = [note(0, 1), note(1, 2), note(2, 3)]
  assert.deepEqual(placesOf(keepingPlaces(now, before, 600)), [8, 32, 56])
})
