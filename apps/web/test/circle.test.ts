// Where the circle of choices stands, what a finger on it means, and how writing
// goes on after a choice.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  newScore,
  odeToJoy,
  staffMeasureAt,
  TICKS_PER_QUARTER,
  type EventRef,
} from '@gakufu/core'
import { remove } from '../src/changes.ts'
import { addAbove } from '../src/chordNotes.ts'
import {
  choiceAt,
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
import { goOnWriting } from '../src/circle/writing.ts'
import { NORMAL, openScore, undo, type Editor } from '../src/editor.ts'
import { typeLetter } from '../src/entry.ts'
import { setBase } from '../src/lengths.ts'
import { setEditing, toggleNotes } from '../src/modes.ts'
import { select } from '../src/selection.ts'

const PHONE = { left: 0, top: 0, right: 390, bottom: 844 }

// What a finger means that slides from where a circle opened under it through
// some places, `after` so many milliseconds, while the score is changed or, with
// `isViewing`, only looked at.
function slidThrough(
  start: Point,
  middle: Point,
  after: number,
  through: Point[],
  isViewing = false,
) {
  const ways: Way[] = [...WAYS]
  const slide = through.reduce(
    (one, at) => slideOn(one, at, after),
    startSlide(start, middle, 0, !isViewing),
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

test('a slide goes to the choice it goes straight to, and to none between two or where there is none', () => {
  assert.equal(towards({ x: 0, y: -70 }, [...WAYS]), 'n')
  assert.equal(towards({ x: 50, y: -50 }, [...WAYS]), 'ne')
  assert.equal(towards({ x: -70, y: 10 }, [...WAYS]), 'w')
  assert.equal(towards({ x: 29, y: -70 }, [...WAYS]), undefined)
  assert.equal(towards({ x: 50, y: -50 }, ['n', 's']), undefined)
})

test('a finger is on a choice where its button is, and on none between two or past the rim', () => {
  const middle = { x: 200, y: 400 }
  const on = (x: number, y: number) => choiceAt({ x, y }, middle, [...WAYS])
  assert.equal(on(200, 324), 'n')
  assert.equal(on(200, 298), 'n')
  assert.equal(on(200, 294), undefined)
  assert.equal(on(200, 360), undefined)
  assert.equal(on(229, 330), undefined)
  assert.equal(on(146, 346), 'nw')
})

test('a finger that slides soon after the circle opens is read by its way alone, wherever the circle had to move', () => {
  const corner = { x: 380, y: 800 }
  const middle = middleFor(corner, PHONE)
  const up = [{ x: 380, y: 730 }]
  assert.equal(slidThrough(corner, middle, 400, up).way, 'n')
})

test('while viewing, a finger that slides at once is read by where it is, as a later one is', () => {
  const corner = { x: 380, y: 800 }
  const middle = middleFor(corner, PHONE)
  const slid = (at: Point) => slidThrough(corner, middle, 100, [at], true)
  assert.equal(slid({ x: 380, y: 730 }).way, undefined)
  assert.equal(slid({ x: 230, y: 642 }).way, 'n')
})

test('a slide that goes on past the circle is a scroll, and means nothing', () => {
  const at = { x: 200, y: 400 }
  for (const [after, isViewing] of [
    [100, false],
    [900, false],
    [100, true],
  ] as const) {
    const up = (y: number) =>
      slidThrough(at, at, after, [{ x: 200, y }], isViewing).way
    assert.equal(up(330), 'n')
    assert.equal(up(290), undefined)
  }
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

test('a finger held near an edge, where a choice of the circle is under it, means nothing there, and nothing once it is back', () => {
  const edge = { x: 60, y: 400 }
  const middle = middleFor(edge, PHONE)
  const slid = (...through: Point[]) =>
    slidThrough(edge, middle, 900, through).way
  assert.equal(slid({ x: 60, y: 420 }), undefined)
  assert.equal(slid({ x: 95, y: 400 }), 'w')
  assert.equal(slid({ x: 160, y: 324 }), 'n')
  assert.equal(slid({ x: 160, y: 324 }, { x: 72, y: 392 }), undefined)
})

test('a finger that goes back to where it came down means nothing on the circle of a choice either', () => {
  const began = { x: 200, y: 120 }
  const at = { x: 276, y: 190 }
  const back = (to: Point) => {
    const slide = { ...startSlide(at, at, 0, true), began }
    return meant(slideOn(slide, to, 100), to, [...WAYS])
  }
  assert.equal(back({ x: 206, y: 124 }), undefined)
  assert.equal(back({ x: 240, y: 154 }), 'nw')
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

test('a tap is on an open circle as far out as its plate, and beside it from there', () => {
  const middle = { x: 200, y: 400 }
  assert.equal(isOnCircle({ x: 305, y: 400 }, middle), true)
  assert.equal(isOnCircle({ x: 200, y: 508 }, middle), false)
})

// An event of the first measure of Ode to Joy, whose upper staff has the
// quarters E E F G there.
function eventOf(event: number): EventRef {
  return { part: 0, staff: 0, measure: 0, voice: 0, event }
}

function written({ score }: Editor): string[] {
  const { voices } = staffMeasureAt(score, eventOf(0))
  return (voices[0]?.events ?? []).map(
    ({ notes, duration }) => `${notes[0]?.step ?? 'rest'} ${duration.base}`,
  )
}

// What a choice leaves that is made for a note while notes are written.
function madeAt(
  writing: Editor,
  event: number,
  change: (editor: Editor) => Editor,
): Editor {
  const holding = { ...select(writing, eventOf(event)), mode: NORMAL }
  return goOnWriting(change(holding), writing)
}

test('after a choice, and after an undo of it, writing goes on where it was', () => {
  const ode = setEditing(openScore(odeToJoy()), true)
  const writing = toggleNotes(select(ode, eventOf(3)))
  const deleted = madeAt(writing, 1, remove)
  assert.deepEqual(written(deleted), [
    'E quarter',
    'rest quarter',
    'F quarter',
    'G quarter',
  ])
  const undone = undo(deleted)
  assert.deepEqual(written(undone), written(writing))
  const untouched = madeAt(writing, 1, (editor) => editor)
  for (const { mode, cursor, selection } of [deleted, undone, untouched]) {
    assert.equal(mode.name, 'notes')
    assert.equal(cursor.tick, 3 * TICKS_PER_QUARTER)
    assert.deepEqual(selection?.head, eventOf(3))
  }
})

test('writing goes on after a note that a choice makes last over the place it was at', () => {
  const ode = setEditing(openScore(odeToJoy()), true)
  const gap = remove(select(ode, eventOf(2)))
  const writing = toggleNotes(select(gap, eventOf(2)))
  assert.equal(writing.cursor.tick, 2 * TICKS_PER_QUARTER)
  const longer = madeAt(writing, 1, (editor) => setBase(editor, 'half'))
  assert.deepEqual(written(longer), ['E quarter', 'E half', 'G quarter'])
  assert.equal(longer.cursor.tick, 3 * TICKS_PER_QUARTER)
})

test('the first letter in a new score goes over a note that a choice put where writing begins', () => {
  const writing = openScore(
    newScore({
      id: 'new',
      title: 'New',
      instrument: 'piano',
      key: { fifths: 0, mode: 'major' },
      time: { beats: 4, beatType: 4 },
      measures: 1,
    }),
  )
  const put = madeAt(writing, 0, addAbove)
  assert.deepEqual(written(put), ['B whole'])
  assert.deepEqual(written(typeLetter(typeLetter(put, 'C'), 'D')), [
    'C quarter',
    'D quarter',
    'rest half',
  ])
})
