// Where a sign stands when others are in its way.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clearOf } from '../src/clearance.ts'

const SIGN = { left: 0, right: 10, height: 10 }

test('a sign stands half a space past each thing in its way, and stays where nothing is', () => {
  const near = { x: 0, y: 100, w: 10, h: 10 }
  const far = { x: 0, y: 125, w: 10, h: 10 }
  const beside = { x: 13, y: 100, w: 10, h: 10 }
  assert.equal(clearOf([beside], 'below', 100, SIGN), 100)
  assert.equal(clearOf([near], 'below', 100, SIGN), 115)
  // Past the near one there is no room for it before the far one.
  assert.equal(clearOf([far, near], 'below', 100, SIGN), 140)
  assert.equal(clearOf([near, far], 'above', 135, SIGN), 95)
})

test('a sign ends its way past a box whose edge does not add up exactly', () => {
  // 0.3 + 5 - 5 is a little less than 0.3, so by that sum the sign never
  // gets clear of a box that ends at 0.3.
  const box = { x: 0, y: 0, w: 10, h: 0.3 }
  assert.ok(box.h + 5 - 5 < box.h)
  assert.equal(clearOf([box], 'below', 0, SIGN), 5.3)
})
