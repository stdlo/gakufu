// Where the circle of choices stands, and what a finger on it means.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  hasTurned,
  isOnCircle,
  meant,
  middleFor,
  slideOn,
  startSlide,
  towards,
  WAYS,
  type Point,
  type Way,
} from '../src/circle/ring.ts'

const PHONE = { left: 0, top: 0, right: 390, bottom: 844 }

// What a finger means that slides from where a circle opened under it through
// some places, `after` so many milliseconds.
function slidThrough(
  start: Point,
  middle: Point,
  after: number,
  through: Point[],
  ways: Way[] = [...WAYS],
) {
  const slide = through.reduce(
    (one, at) => slideOn(one, at, after),
    startSlide(start, middle, 0),
  )
  const at = through.at(-1) ?? start
  return { way: meant(slide, at, ways), turned: hasTurned(slide, at) }
}

test('a circle is round the finger, and near an edge moves in only as far as shows it whole', () => {
  assert.deepEqual(middleFor({ x: 200, y: 400 }, PHONE), { x: 200, y: 400 })
  assert.deepEqual(middleFor({ x: 10, y: 400 }, PHONE), { x: 160, y: 400 })
  assert.deepEqual(middleFor({ x: 385, y: 840 }, PHONE), { x: 230, y: 718 })
  // What covers the edges of the screen is kept clear of too.
  assert.deepEqual(
    middleFor({ x: 10, y: 10 }, { ...PHONE, left: 40, top: 50 }),
    { x: 200, y: 176 },
  )
})

test('a circle on a screen too small for it is in the middle of it', () => {
  assert.deepEqual(
    middleFor({ x: 0, y: 0 }, { left: 0, top: 0, right: 300, bottom: 200 }),
    { x: 150, y: 100 },
  )
})

test('a slide goes to the nearest choice, and to none far from every one', () => {
  assert.equal(towards({ x: 0, y: -70 }, [...WAYS]), 'n')
  assert.equal(towards({ x: 50, y: -50 }, [...WAYS]), 'ne')
  assert.equal(towards({ x: -70, y: 10 }, [...WAYS]), 'w')
  // A circle of few choices takes a careless slide too.
  assert.equal(towards({ x: 50, y: -50 }, ['n', 's']), 'n')
  assert.equal(towards({ x: 70, y: 0 }, ['n', 's']), undefined)
})

test('a finger that slides soon after the circle opens is read by its way alone, wherever the circle had to move', () => {
  const corner = { x: 380, y: 800 }
  const middle = middleFor(corner, PHONE)
  const up = [{ x: 380, y: 730 }]
  assert.equal(slidThrough(corner, middle, 400, up).way, 'n')
})

test('a finger that slides later is read by where it is on the circle, and means nothing until it is there', () => {
  const corner = { x: 380, y: 800 }
  const middle = middleFor(corner, PHONE)
  assert.equal(
    slidThrough(corner, middle, 900, [{ x: 380, y: 700 }]).way,
    undefined,
  )
  assert.equal(slidThrough(corner, middle, 900, [{ x: 306, y: 718 }]).way, 'e')
})

test('a finger held near an edge, where a choice of the circle is under it, means that only once it has gone somewhere', () => {
  const edge = { x: 60, y: 400 }
  const middle = middleFor(edge, PHONE)
  const slid = (...through: Point[]) =>
    slidThrough(edge, middle, 900, through).way
  assert.equal(slid({ x: 60, y: 420 }), undefined)
  assert.equal(slid({ x: 100, y: 400 }), 'w')
  assert.equal(slid({ x: 10, y: 400 }), 'w')
  assert.equal(slid({ x: 100, y: 400 }, { x: 62, y: 400 }), 'w')
})

test('a finger that slides back to the middle, or only trembles, means nothing', () => {
  const at = { x: 200, y: 400 }
  assert.equal(slidThrough(at, at, 100, [{ x: 208, y: 408 }]).way, undefined)
  for (const after of [100, 900]) {
    const back = [
      { x: 200, y: 330 },
      { x: 202, y: 395 },
    ]
    const slid = slidThrough(at, at, after, back)
    assert.deepEqual(slid, { way: undefined, turned: false })
  }
})

test('a known slide that turns goes on into the choice it went to, and one that goes straight on does not', () => {
  const at = { x: 200, y: 400 }
  const out = { x: 270, y: 400 }
  const turned = (to: Point, after = 100) =>
    slidThrough(at, at, after, [{ x: 230, y: 400 }, out, to]).turned
  assert.equal(turned({ x: 270, y: 350 }), true)
  assert.equal(turned({ x: 270, y: 350 }, 400), true)
  assert.equal(turned({ x: 320, y: 405 }), false)
  // One who reads the circle may wander on it.
  assert.equal(turned({ x: 270, y: 350 }, 900), false)
})

test('a tap is on an open circle as far out as its words, and beside it from there', () => {
  const middle = { x: 200, y: 400 }
  assert.equal(isOnCircle({ x: 340, y: 400 }, middle), true)
  assert.equal(isOnCircle({ x: 200, y: 570 }, middle), false)
})
