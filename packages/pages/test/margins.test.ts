import assert from 'node:assert/strict'
import { test } from 'node:test'
import { framed, framesOf } from '../src/margins.ts'

test('every page is shown as large, with its music at the same place', () => {
  const frames = framesOf([
    { left: 100, top: 80, right: 1100, bottom: 1480 },
    { left: 180, top: 60, right: 1160, bottom: 1400 },
    // The last page of a piece, half empty.
    { left: 120, top: 90, right: 1120, bottom: 700 },
  ])
  assert.deepEqual(frames, [
    { left: 75, top: 55, right: 1125, bottom: 1505 },
    { left: 155, top: 35, right: 1205, bottom: 1485 },
    { left: 95, top: 65, right: 1145, bottom: 1515 },
  ])
})

test('a page with more on it than the others is shown whole, and they stay as large', () => {
  const usual = { left: 100, top: 80, right: 1100, bottom: 1480 }
  const larger = { left: 10, top: 5, right: 1290, bottom: 1600 }
  const frames = framesOf([usual, usual, larger])
  assert.deepEqual(frames[0], { left: 75, top: 55, right: 1125, bottom: 1505 })
  assert.deepEqual(frames[2], {
    left: -15,
    top: -20,
    right: 1315,
    bottom: 1625,
  })
})

test('a title alone stands in the middle, and an empty page is as large as the rest', () => {
  const frames = framesOf([
    { left: 100, top: 80, right: 1100, bottom: 1480 },
    { left: 500, top: 600, right: 700, bottom: 650 },
    undefined,
  ])
  assert.deepEqual(frames[1], { left: 75, top: 575, right: 1125, bottom: 2025 })
  assert.deepEqual(frames[2], {
    left: -25,
    top: -25,
    right: 1025,
    bottom: 1425,
  })
})

test('print among the scans of a book keeps all of its page, and a scan is framed', () => {
  const size = { width: 1200, height: 1600 }
  const whole = { left: 0, top: 0, right: 1200, bottom: 1600 }
  const cleaning = { ...size, turn: 0 as const, slant: 0, bend: [], bytes: 9 }
  const content = { left: 100, top: 80, right: 1100, bottom: 1480 }
  const page = { ...size, frame: whole, lines: [], cuts: [0] }
  const pages = framed([
    { ...page, number: 1 },
    { ...page, number: 2, cleaned: { ...cleaning, content } },
  ])
  assert.deepEqual(
    pages.map(({ frame }) => frame),
    [whole, { left: 75, top: 55, right: 1125, bottom: 1505 }],
  )
})
