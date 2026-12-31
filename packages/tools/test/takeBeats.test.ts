import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PlayedNote } from '@gakufu/core'
import {
  beatAtTime,
  guessedBeats,
  inBeats,
  nearTempo,
  steadyBeats,
  tappedBeats,
  timeOfBeat,
  withBeatAt,
  withFirstAt,
  withTimesAsMany,
  type BeatMap,
} from '../src/index.ts'

// The times of the first beats of a map, to the millisecond.
function firstTimes(map: BeatMap, count: number): number[] {
  return Array.from(
    { length: count },
    (_, beat) => Math.round(timeOfBeat(map, beat) * 1000) / 1000,
  )
}

function near(actual: number[], expected: number[], within: number): void {
  assert.equal(actual.length, expected.length)
  for (const [index, time] of expected.entries()) {
    const off = Math.abs((actual[index] ?? Infinity) - time)
    assert.ok(off <= within, `beat ${index}: ${actual[index]}, not ${time}`)
  }
}

function notesAt(starts: number[]): PlayedNote[] {
  return starts.map((start, index) => ({
    midi: 60 + (index % 5),
    start,
    end: (starts[index + 1] ?? start + 0.5) - 0.05,
  }))
}

// A beat a second, of which the first and the fifth are set.
const SET: BeatMap = {
  marks: [
    { beat: 0, time: 0 },
    { beat: 4, time: 4 },
  ],
  tempo: 60,
}

test('one beat moved changes how fast all of them go', () => {
  const steady = steadyBeats(1, 120)
  assert.deepEqual(firstTimes(steady, 4), [1, 1.5, 2, 2.5])
  assert.deepEqual(
    firstTimes(withBeatAt(steady, 2, 2.2), 4),
    [1, 1.6, 2.2, 2.8],
  )
})

test('a beat moved between two that are set changes only those between them', () => {
  assert.deepEqual(
    firstTimes(withBeatAt(SET, 2, 2.4), 6),
    [0, 1.2, 2.4, 3.2, 4, 5],
  )
})

test('a beat is never moved past the next one that is set', () => {
  const { marks } = withBeatAt(SET, 2, 9)
  assert.deepEqual(
    marks.map(({ beat, time }) => [beat, Math.round(time * 1000)]),
    [
      [0, 0],
      [2, 3700],
      [4, 4000],
    ],
  )
})

test('the first beat is put at a time, and the beats before it are a pickup', () => {
  const map = withFirstAt(steadyBeats(0, 60), 3.1)
  assert.deepEqual(firstTimes(map, 3), [3.1, 4.1, 5.1])
  assert.equal(Math.round(beatAtTime(map, 2.1)), -1)
})

test('a beat that stays where it is changes nothing', () => {
  assert.equal(withBeatAt(SET, 3, 3), SET)
  const pressed = withBeatAt(SET, 2, 9)
  assert.equal(withBeatAt(pressed, 2, 9), pressed)
  assert.equal(withFirstAt(SET, 0), SET)
})

test('twice and half as many beats keep the first', () => {
  const map = steadyBeats(1, 60)
  assert.deepEqual(firstTimes(withTimesAsMany(map, 2), 3), [1, 1.5, 2])
  assert.deepEqual(firstTimes(withTimesAsMany(map, 0.5), 3), [1, 3, 5])
})

test('taps are taken to be on the notes beside them, and a tap left out is counted', () => {
  const notes = notesAt([1, 1.5, 2, 2.5, 3, 3.5])
  const map = tappedBeats([1.05, 1.46, 2.04, 3.03, 3.55], notes)
  assert.ok(map)
  assert.deepEqual(firstTimes(map, 6), [1, 1.5, 2, 2.5, 3, 3.5])
  assert.equal(tappedBeats([1], notes), undefined)
})

test('the beats of a tune played unevenly are guessed', () => {
  // Quarters and eighths at 100 a minute, each a little early or late.
  const starts = [
    0.61, 1.19, 1.81, 2.11, 2.39, 3.0, 3.62, 4.19, 4.8, 5.42, 5.7, 6.01, 6.59,
    7.2,
  ]
  const map = guessedBeats(notesAt(starts))
  near(
    firstTimes(map, 12),
    [0.6, 1.2, 1.8, 2.4, 3, 3.6, 4.2, 4.8, 5.4, 6, 6.6, 7.2],
    0.06,
  )
})

test('the beats of a player who slows down are followed', () => {
  // Each beat lasts a two-hundredth of a second longer than the one before.
  const starts = Array.from(
    { length: 24 },
    (_, beat) => 1 + beat * 0.5 + (beat * (beat - 1)) / 400,
  )
  near(firstTimes(guessedBeats(notesAt(starts)), 24), starts, 0.06)
})

test('two notes say nothing of a beat, which is then a steady one from the first', () => {
  assert.deepEqual(
    firstTimes(guessedBeats(notesAt([0.7, 2])), 3),
    [0.7, 1.3, 1.9],
  )
})

test('beats guessed at half or a quarter of the tempo that was meant are doubled until they are near it', () => {
  const meant = (guessed: number, tempo: number) =>
    firstTimes(nearTempo(steadyBeats(1, guessed), tempo), 3)
  assert.deepEqual(meant(58, 120), [1, 1.517, 2.034])
  assert.deepEqual(meant(31, 120), [1, 1.484, 1.968])
  assert.deepEqual(meant(118, 60), [1, 2.017, 3.034])
  assert.deepEqual(meant(110, 120), [1, 1.545, 2.091])
})

test('notes are counted in beats', () => {
  assert.deepEqual(
    inBeats([{ midi: 60, start: 2, end: 2.25 }], steadyBeats(1, 120)),
    [{ midi: 60, start: 2, end: 2.5 }],
  )
})
