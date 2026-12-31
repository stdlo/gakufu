import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  keptOrNot,
  letGo,
  letGoKept,
  struck,
  type Held,
} from '../src/piano/held.ts'

// What is written as keys go down and come up, each at its time in milliseconds.
function writtenBy(...keys: [number, 'down' | 'up', number][]): number[][] {
  let held: Held[] = []
  const written: number[][] = []
  for (const [midi, goes, now] of keys) {
    if (goes === 'down') {
      held = struck(held, midi, now)
      continue
    }
    const after = letGo(held, midi, now)
    held = after.held
    if (after.writes.length > 0) {
      written.push(after.writes.toSorted((a, b) => a - b))
    }
  }
  assert.deepEqual(held, [])
  return written
}

test('a key writes its note once it is let go', () => {
  assert.deepEqual(writtenBy([60, 'down', 0], [60, 'up', 80]), [[60]])
})

test('keys struck together are one chord, however soon they are let go', () => {
  assert.deepEqual(
    writtenBy(
      [60, 'down', 0],
      [64, 'down', 20],
      [67, 'down', 45],
      [60, 'up', 90],
      [67, 'up', 95],
      [64, 'up', 99],
    ),
    [[60, 64, 67]],
  )
})

test('keys put down one after another and held are one chord', () => {
  assert.deepEqual(
    writtenBy(
      [60, 'down', 0],
      [64, 'down', 400],
      [67, 'down', 800],
      [64, 'up', 1200],
      [60, 'up', 1300],
      [67, 'up', 1300],
    ),
    [[60, 64, 67]],
  )
})

test('a key that is still down for a moment as the next goes down is a note of its own', () => {
  assert.deepEqual(
    writtenBy(
      [60, 'down', 0],
      [62, 'down', 200],
      [60, 'up', 240],
      [64, 'down', 400],
      [62, 'up', 430],
      [64, 'up', 600],
    ),
    [[60], [62], [64]],
  )
})

test('keys pressed with Shift down are one chord once it is let go, and one pressed again is not in it', () => {
  const press = (held: Held[], midi: number, now: number) =>
    held.some((key) => key.midi === midi)
      ? keptOrNot(held, midi, true)
      : keptOrNot(struck(held, midi, now), midi, false)
  const kept = press(press(press(press([], 60, 0), 63, 500), 64, 900), 63, 1200)
  assert.deepEqual(letGoKept(kept), { held: [], writes: [60, 64] })
})
