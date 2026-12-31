import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  dropped,
  droppedFrom,
  kept,
  letGo,
  letGoKept,
  struck,
  type Held,
  type Press,
} from '../src/piano/held.ts'

function by(key: string | number, from = 'finger'): Press {
  return { from, key }
}

// What is written as keys go down and come up, each at its time in milliseconds.
function writtenBy(...keys: [number, 'down' | 'up', number][]): number[][] {
  let held: Held[] = []
  const written: number[][] = []
  for (const [midi, goes, now] of keys) {
    if (goes === 'down') {
      held = struck(held, by(midi), midi, now)
      continue
    }
    const after = letGo(held, by(midi), now)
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
  const keep = (held: Held[], midi: number, now: number) =>
    kept(struck(held, by(midi), midi, now), midi)
  const three = keep(keep(keep([], 60, 0), 63, 500), 64, 900)
  assert.deepEqual(letGoKept(dropped(three, by(63))), {
    held: [],
    writes: [60, 64],
  })
})

test('a key that Shift keeps is not written again once another has written it with its own', () => {
  const both = struck(
    kept(struck([], by(60), 60, 0), 60),
    by(64, 'Stage'),
    64,
    500,
  )
  const { held, writes } = letGo(both, by(64, 'Stage'), 900)
  assert.deepEqual(writes, [64, 60])
  assert.deepEqual(letGoKept(held), { held: [], writes: [] })
})

test('what is let go is what that letter or finger put down, whatever it would play now', () => {
  const held = struck([], by('KeyA', 'letters'), 60, 0)
  assert.deepEqual(letGo(held, by('KeyA', 'letters'), 300), {
    held: [],
    writes: [60],
  })
  assert.deepEqual(letGo(held, by('KeyS', 'letters'), 300), {
    held,
    writes: [],
  })
})

test('an instrument that is unplugged holds nothing, and what others hold stays', () => {
  const both = struck(
    struck([], by(60, 'Stage'), 60, 0),
    by('KeyD', 'letters'),
    64,
    500,
  )
  assert.deepEqual(
    droppedFrom(both, 'Stage').map(({ midi }) => midi),
    [64],
  )
})
