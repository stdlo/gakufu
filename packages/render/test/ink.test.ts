// Where what is drawn leaves ink.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { inkOf } from '../src/ink.ts'

test('a line is as wide as its stroke, and ends where it is drawn to', () => {
  const ink = inkOf((ctx) => {
    ctx.setLineWidth(2)
    ctx.beginPath()
    ctx.moveTo(10, 20)
    ctx.lineTo(40, 20)
    ctx.lineTo(40, 30)
    ctx.stroke()
  })
  assert.deepEqual(ink, [
    { x: 10, y: 19, w: 30, h: 2 },
    { x: 39, y: 20, w: 2, h: 10 },
  ])
})

test('a slanted line leaves the corners it does not go through free', () => {
  const ink = inkOf((ctx) => {
    ctx.setLineWidth(0)
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(20, 40)
    ctx.stroke()
  })
  assert.deepEqual(ink, [
    { x: 0, y: 0, w: 10, h: 20 },
    { x: 10, y: 20, w: 10, h: 20 },
  ])
})

test('what is drawn turned on its side has its ink where it is turned to', () => {
  const [ink] = inkOf((ctx) => {
    ctx.openRotation(90, 0, 0)
    ctx.fillRect(0, 0, 10, 4)
    ctx.closeRotation()
  })
  assert.ok(ink)
  const { x, y, w, h } = ink
  assert.deepEqual([x, y, w, h].map(Math.round), [-4, 0, 4, 10])
})
