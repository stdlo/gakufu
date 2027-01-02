import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  canStepAside,
  clearOf,
  clearOfAll,
  clearPlace,
  coveredBy,
  edgeAt,
  fitIn,
  madeLower,
  movedBy,
  resized,
  usualWidth,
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

test('a window goes the shorter way clear of what opens where it is, is made narrower or lower where it has to be, and stays when there is no way', () => {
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
  const high = { left: 350, top: 0, width: 300, height: 700 }
  assert.deepEqual(clearOf(ROOM, BOX, high), { ...BOX, left: 658, width: 334 })
  const all = { left: 100, top: 0, width: 800, height: 700 }
  assert.deepEqual(clearOf(ROOM, BOX, all), BOX)
})

test('a window let go near an edge docks there, and nowhere else', () => {
  assert.equal(edgeAt(ROOM, { x: 20, y: 300 }), 'left')
  assert.equal(edgeAt(ROOM, { x: 980, y: 300 }), 'right')
  assert.equal(edgeAt(ROOM, { x: 500, y: 690 }), 'bottom')
  assert.equal(edgeAt(ROOM, { x: 500, y: 10 }), undefined)
})

const LEAST = { width: 300, height: 140 }

test('an edge or a corner that is drawn along leaves the ones across from it where they are', () => {
  const by = { x: 40, y: 30 }
  assert.deepEqual(resized(ROOM, BOX, 'se', by, LEAST), {
    left: 400,
    top: 200,
    width: 400,
    height: 330,
  })
  assert.deepEqual(resized(ROOM, BOX, 'nw', by, LEAST), {
    left: 440,
    top: 230,
    width: 320,
    height: 270,
  })
  // It goes as far as its room does, and is never too small to use.
  const far = { x: -2000, y: -2000 }
  assert.deepEqual(resized(ROOM, BOX, 'nw', far, LEAST), {
    left: 8,
    top: 8,
    width: 752,
    height: 492,
  })
  assert.equal(resized(ROOM, BOX, 'w', { x: 300, y: 0 }, LEAST).width, 300)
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
  assert.deepEqual(coveredBy(ROOM, low, 200, false), { top: 0, bottom: 308 })
  assert.deepEqual(coveredBy(ROOM, { ...BOX, top: 8 }, 200, false), {
    top: 308,
    bottom: 0,
  })
  const wide = { width: 1920, height: 900 }
  const onDesk = { ...BOX, left: 1552 }
  assert.deepEqual(coveredBy(wide, onDesk, 200, false), { top: 0, bottom: 0 })
})

test('music is not scrolled out from under a window that leaves no whole line of it over or under it', () => {
  // There are 200 pixels over it and under it.
  assert.deepEqual(coveredBy(ROOM, BOX, 210, false), { top: 0, bottom: 0 })
  assert.deepEqual(coveredBy(ROOM, BOX, 190, false), { top: 0, bottom: 500 })
})

test('a window made lower for a line of music stands at an end of its room and leaves the line the rest', () => {
  const high = { ...BOX, top: 100, height: 580 }
  assert.deepEqual(madeLower(ROOM, high, 200, 'foot'), {
    ...BOX,
    top: 200,
    height: 492,
  })
  assert.deepEqual(madeLower(ROOM, high, 200, 'top'), {
    ...BOX,
    top: 8,
    height: 492,
  })
  assert.equal(madeLower(ROOM, BOX, 200, 'top').height, 300)
})

test('a window steps aside only where the room holds it at either side of what is worked on', () => {
  assert.equal(canStepAside(ROOM, { ...BOX, width: 480 }), true)
  assert.equal(canStepAside(ROOM, { ...BOX, width: 520 }), false)
})

test('a window that nobody has resized is as wide as the desk beside the sheet, where that is wide enough to read, and else over the music', () => {
  assert.equal(usualWidth({ width: 1440, height: 900 }, 520, 360), 520)
  assert.equal(usualWidth({ width: 1920, height: 1080 }, 520, 360), 394)
  assert.equal(usualWidth({ width: 2560, height: 1440 }, 520, 360), 520)
})

test('a window goes to the nearest place that is clear of every other, and is smaller only where the room has none', () => {
  const room = { width: 1000, height: 800 }
  const least = { width: 300, height: 320 }
  const atCorner = { left: 662, top: 292, width: 330, height: 500 }
  const fingering = { left: 472, top: 587, width: 520, height: 205 }
  assert.deepEqual(clearOfAll(room, atCorner, [fingering], least), {
    left: 662,
    top: 79,
    width: 330,
    height: 500,
  })
  const tuner = { left: 662, top: 79, width: 330, height: 500 }
  assert.deepEqual(clearOfAll(room, atCorner, [fingering, tuner], least), {
    left: 134,
    top: 292,
    width: 330,
    height: 500,
  })
  const piano = { left: 0, top: 400, width: 1000, height: 400 }
  assert.deepEqual(clearOfAll(room, atCorner, [piano], least), {
    left: 662,
    top: 72,
    width: 330,
    height: 320,
  })
  const inTheMiddle = { left: 290, top: 8, width: 420, height: 784 }
  assert.equal(clearOfAll(room, atCorner, [inTheMiddle], least), undefined)
})

test('a window lies over what opens before it lies over another window', () => {
  const room = { width: 1000, height: 800 }
  const least = { width: 300, height: 320 }
  const box = { left: 662, top: 292, width: 330, height: 500 }
  const fingering = { left: 8, top: 8, width: 520, height: 784 }
  const opened = { left: 700, top: 0, width: 300, height: 500 }
  assert.deepEqual(clearPlace(room, box, [fingering], [opened], least), box)
})
