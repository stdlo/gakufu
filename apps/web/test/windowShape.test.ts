import assert from 'node:assert/strict'
import { test } from 'node:test'
import { shapeOf, type Shape } from '../src/windowShape.ts'

// The arrangements of a window as it is drawn from one size to another, each
// once where it stays.
function shapesThrough(
  shows: Parameters<typeof shapeOf>[1],
  from: [number, number],
  to: [number, number],
): Shape[] {
  const shapes: Shape[] = []
  for (let step = 0; step <= 500; step += 1) {
    const at = (index: 0 | 1) =>
      from[index] + ((to[index] - from[index]) * step) / 500
    const size = { width: at(0), height: at(1) }
    const shape = shapeOf(size, shows, shapes.at(-1) ?? 'tall')
    if (shape !== shapes.at(-1)) shapes.push(shape)
  }
  return shapes
}

test('the hands are one under another in a high window, side by side in a wide one, and with their words beside them in a low one', () => {
  const all = ['guitar', 'piano', 'recorder'] as const
  assert.equal(shapeOf({ width: 520, height: 780 }, [...all], 'tall'), 'tall')
  assert.equal(shapeOf({ width: 1100, height: 540 }, [...all], 'tall'), 'wide')
  assert.equal(shapeOf({ width: 1280, height: 180 }, [...all], 'tall'), 'low')
  assert.equal(shapeOf({ width: 1280, height: 180 }, ['guitar'], 'tall'), 'low')
})

test('a neck is under its shapes in a window that is large both ways, where it is larger than beside them', () => {
  assert.equal(shapeOf({ width: 1400, height: 810 }, ['guitar'], 'low'), 'tall')
})

test('a window drawn from its least to its largest changes its arrangement twice at most, and later on the way back', () => {
  const least: [number, number] = [300, 140]
  const largest: [number, number] = [1400, 820]
  for (const shows of [
    ['guitar' as const],
    ['piano' as const],
    ['recorder' as const],
    ['guitar' as const, 'piano' as const, 'recorder' as const],
  ]) {
    assert.ok(shapesThrough(shows, least, largest).length <= 3, shows.join())
    assert.ok(shapesThrough(shows, largest, least).length <= 3, shows.join())
  }
  const shows = ['guitar' as const]
  const between = { width: 700, height: 300 }
  assert.equal(shapeOf(between, shows, 'tall'), 'tall')
  assert.equal(shapeOf(between, shows, 'low'), 'low')
})
