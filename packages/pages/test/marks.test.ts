// What is written on a book's pages: its lines, taking them back, and the page
// that is shown round them.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  curveThrough,
  framedAround,
  isTouched,
  pathThrough,
  strokesIn,
  type Stroke,
} from '../src/marks.ts'
import {
  doneAgain,
  NOTHING_WRITTEN,
  stepped,
  strokesOn,
  takenBack,
} from '../src/writing.ts'
import { pdfOf } from '../src/pdf.ts'

const PAGE = {
  number: 4,
  width: 1000,
  height: 1400,
  frame: { left: 100, top: 100, right: 900, bottom: 1300 },
  lines: [],
  cuts: [],
}

function stroke(id: number, points: number[], width = 0.002): Stroke {
  return { id, ink: 'black', width, points }
}

test('a line goes smoothly from its first place to its last, and a dot stays where it is', () => {
  const places = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 20, y: 10 },
  ]
  assert.equal(pathThrough(places), 'M0 0Q10 0 15 5Q20 10 20 10')
  assert.equal(pathThrough([{ x: 3.14, y: 2 }]), 'M3.1 2Q3.1 2 3.1 2')
  assert.equal(pathThrough([]), '')
})

test('the eraser touches a line it comes near, crosses, or rests on, and no other', () => {
  const line = stroke(1, [0.1, 0.1, 0.3, 0.1])
  const dot = stroke(2, [0.5, 0.5])
  const touches = (one: Stroke, from: [number, number], to = from) =>
    isTouched(one, { x: from[0], y: from[1] }, { x: to[0], y: to[1] }, 0.01)
  assert.ok(touches(line, [0.2, 0.105]))
  // From one side to the other between two events.
  assert.ok(touches(line, [0.2, 0], [0.2, 0.2]))
  assert.ok(!touches(line, [0.2, 0.12]))
  assert.ok(!touches(line, [0.4, 0], [0.4, 0.2]))
  assert.ok(touches(dot, [0.505, 0.5]))
  assert.ok(!touches(dot, [0.52, 0.5]))
})

test('what was written, erased, and cleared is taken back a step at a time and done again, in the order it was written', () => {
  const [one, two, three] = [1, 2, 3].map((id) => stroke(id, [0, 0]))
  assert.ok(one && two && three)
  let writing = NOTHING_WRITTEN
  for (const written of [one, two, three]) {
    writing = stepped(writing, { page: 4, come: [written], gone: [] })
  }
  writing = stepped(writing, { page: 4, come: [], gone: [two] })
  writing = stepped(writing, { page: 4, come: [], gone: [one, three] })
  assert.deepEqual(strokesOn(writing, 4), [])

  const cleared = takenBack(writing, [4])
  assert.deepEqual(cleared?.step, { page: 4, come: [one, three], gone: [] })
  const erased = takenBack(cleared.writing, [4])
  assert.ok(erased)
  assert.deepEqual(strokesOn(erased.writing, 4), [one, two, three])
  const again = doneAgain(erased.writing, [4])
  assert.ok(again)
  assert.deepEqual(strokesOn(again.writing, 4), [one, three])

  // Something new takes the place of what was taken back.
  const after = stepped(again.writing, { page: 4, come: [two], gone: [] })
  assert.equal(doneAgain(after, [4]), undefined)
})

test('only what was done on a page in sight is taken back', () => {
  const [one, two] = [stroke(1, [0, 0]), stroke(2, [0, 0])]
  let writing = stepped(NOTHING_WRITTEN, { page: 4, come: [one], gone: [] })
  writing = stepped(writing, { page: 5, come: [two], gone: [] })
  const back = takenBack(writing, [4])
  assert.ok(back)
  assert.deepEqual(strokesOn(back.writing, 4), [])
  assert.deepEqual(strokesOn(back.writing, 5), [two])
  assert.equal(takenBack(back.writing, [4]), undefined)
  // What is done on another page leaves it to be done again.
  const other = stepped(back.writing, { page: 5, come: [], gone: [two] })
  assert.deepEqual(doneAgain(other, [4])?.step.come, [one])
})

test('a page is shown as large as a note in its cut margin needs, and no larger for one inside', () => {
  assert.equal(framedAround(PAGE, [stroke(1, [0.5, 0.5])]), PAGE)
  assert.deepEqual(framedAround(PAGE, [stroke(1, [0.05, 0.5], 0.02)]).frame, {
    ...PAGE.frame,
    left: 40,
  })
})

test('a line on a page cut into pieces is in the piece it begins in, and one in the margin over the page or under it in the first or the last', () => {
  const [over, long, under] = [
    stroke(1, [0.5, -0.1]),
    stroke(2, [0.5, 0.4, 0.5, 0.6]),
    stroke(3, [0.5, 1.6]),
  ]
  const all = [over, long, under]
  const cut = PAGE.width / 2
  const first = { page: 0, top: 0, bottom: cut }
  const last = { page: 0, top: cut, bottom: PAGE.height }
  assert.deepEqual(strokesIn(first, PAGE, all), [over, long])
  assert.deepEqual(strokesIn(last, PAGE, all), [under])
})

test('a line written over a page is in its PDF as a line, in its colour and no further than the page’s part', () => {
  const curve = curveThrough([
    { x: 10, y: 20 },
    { x: 40, y: 50 },
  ])
  assert.ok(curve)
  const within = { left: 0, top: 10, right: 100, bottom: 110 }
  const line = { curve, width: 2, colour: '#ff0033', within }
  const pdf = pdfOf('', [
    { width: 100, height: 200, pictures: [], lines: [line] },
  ])
  assert.match(
    Buffer.from(pdf).toString('latin1'),
    /q 0\.000 90\.000 100\.000 100\.000 re W n\n1 J 1 j 1\.000 0\.000 0\.200 RG 2\.000 w\n10\.000 180\.000 m\n10\.000 180\.000 l\n30\.000 160\.000 40\.000 150\.000 40\.000 150\.000 c\nS Q/,
  )
})
