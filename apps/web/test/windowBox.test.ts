import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  clearOf,
  coveredBy,
  edgeAt,
  fitIn,
  movedBy,
  resized,
} from '../src/windowBox.ts'

const ROOM = { width: 1000, height: 700 }
const BOX = { left: 400, top: 200, width: 360, height: 300 }

test('a window stays inside its room, and is made smaller where the room is', () => {
  assert.deepEqual(fitIn(ROOM, { ...BOX, left: 990, top: -50 }), {
    ...BOX,
    left: 632,
    top: 8,
  })
  assert.deepEqual(fitIn({ width: 320, height: 200 }, BOX), {
    left: 8,
    top: 8,
    width: 304,
    height: 184,
  })
})

test('a window goes the shorter way clear of what opens where it is, is made lower where it has to be, and stays when there is no way', () => {
  const opened = { left: 600, top: 0, width: 380, height: 340 }
  assert.deepEqual(clearOf(ROOM, BOX, opened), { ...BOX, top: 348 })
  const beside = { ...BOX, left: 20 }
  assert.deepEqual(clearOf(ROOM, beside, opened), beside)
  const middle = { left: 100, top: 200, width: 800, height: 250 }
  assert.deepEqual(clearOf(ROOM, BOX, middle), {
    ...BOX,
    top: 458,
    height: 234,
  })
  const all = { left: 100, top: 0, width: 800, height: 700 }
  assert.deepEqual(clearOf(ROOM, BOX, all), BOX)
})

test('a window let go near an edge docks there, and nowhere else', () => {
  assert.equal(edgeAt(ROOM, { x: 20, y: 300 }), 'left')
  assert.equal(edgeAt(ROOM, { x: 980, y: 300 }), 'right')
  assert.equal(edgeAt(ROOM, { x: 500, y: 690 }), 'bottom')
  assert.equal(edgeAt(ROOM, { x: 500, y: 10 }), undefined)
})

test('an edge or a corner that is drawn along leaves the ones across from it where they are', () => {
  const by = { x: 40, y: 30 }
  assert.deepEqual(resized(ROOM, BOX, 'se', by, 600), {
    left: 400,
    top: 200,
    width: 400,
    height: 330,
  })
  assert.deepEqual(resized(ROOM, BOX, 'nw', by, 600), {
    left: 440,
    top: 230,
    width: 320,
    height: 270,
  })
  // It is never higher than what is in it, nor too small to use.
  assert.equal(resized(ROOM, BOX, 's', by, 310).height, 310)
  assert.equal(resized(ROOM, BOX, 'w', { x: 300, y: 0 }, 600).width, 300)
})

test('an arrow key moves a window by a step, and one more at an edge docks it there', () => {
  assert.deepEqual(movedBy(ROOM, BOX, { x: 16, y: 0 }), { ...BOX, left: 416 })
  const atTheRight = { ...BOX, left: 632 }
  assert.equal(movedBy(ROOM, atTheRight, { x: 16, y: 0 }), 'right')
  const atTheTop = { ...BOX, top: 8 }
  assert.deepEqual(movedBy(ROOM, atTheTop, { x: 0, y: -16 }), atTheTop)
})

test('music is scrolled to the larger part of the page that a window leaves, and all of it is used beside a window on the desk', () => {
  const low = { ...BOX, top: 392 }
  assert.deepEqual(coveredBy(ROOM, low, false), { top: 0, bottom: 308 })
  assert.deepEqual(coveredBy(ROOM, { ...BOX, top: 8 }, false), {
    top: 308,
    bottom: 0,
  })
  const wide = { width: 1920, height: 900 }
  const onDesk = { ...BOX, left: 1552 }
  assert.deepEqual(coveredBy(wide, onDesk, false), { top: 0, bottom: 0 })
})
