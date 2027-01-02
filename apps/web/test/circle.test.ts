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
import { accompaniment } from '../../../packages/core/test/accompaniment.ts'
import { remove, removeMeasures } from '../src/changes.ts'
import { addAbove } from '../src/chordNotes.ts'
import {
  choiceAt,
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
import { choicesFor, kindSelected } from '../src/circle/circles.ts'
import { take, takingOf } from '../src/circle/middle.ts'
import { standClear } from '../src/circle/standing.ts'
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
  return { way: meant(slide, at, ways) }
}

test('a circle moves in from an edge as far as shows all of its plate, and is round a finger wherever that leaves it', () => {
  assert.deepEqual(middleFor({ x: 200, y: 400 }, PHONE), { x: 200, y: 400 })
  assert.deepEqual(middleFor({ x: 138, y: 400 }, PHONE), { x: 138, y: 400 })
  assert.deepEqual(middleFor({ x: 252, y: 400 }, PHONE), { x: 252, y: 400 })
  assert.deepEqual(middleFor({ x: 10, y: 400 }, PHONE), { x: 138, y: 400 })
  assert.deepEqual(middleFor({ x: 385, y: 840 }, PHONE), { x: 252, y: 706 })
  // What covers the edges of the screen is kept clear of too.
  assert.deepEqual(
    middleFor({ x: 10, y: 10 }, { ...PHONE, left: 40, top: 50 }),
    { x: 178, y: 188 },
  )
})

test('a circle on a screen too small for it is in the middle of it', () => {
  assert.deepEqual(
    middleFor({ x: 0, y: 0 }, { left: 0, top: 0, right: 260, bottom: 200 }),
    { x: 130, y: 100 },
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
  assert.equal(on(200, 304), 'n')
  assert.equal(on(200, 270), 'n')
  assert.equal(on(200, 268), undefined)
  assert.equal(on(200, 360), undefined)
  assert.equal(on(236, 314), undefined)
  assert.equal(on(132, 332), 'nw')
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
  assert.equal(slid({ x: 252, y: 610 }).way, 'n')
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
    assert.equal(up(255), undefined)
  }
})

test('a finger that slides later is read by where it is on the circle, and means nothing until it is there', () => {
  const corner = { x: 380, y: 800 }
  const middle = middleFor(corner, PHONE)
  assert.equal(
    slidThrough(corner, middle, 900, [{ x: 380, y: 760 }]).way,
    undefined,
  )
  assert.equal(slidThrough(corner, middle, 900, [{ x: 348, y: 706 }]).way, 'e')
})

test('a finger held near an edge, where a choice of the circle is under it, means nothing there, and nothing once it is back', () => {
  const edge = { x: 60, y: 400 }
  const middle = middleFor(edge, PHONE)
  const slid = (...through: Point[]) =>
    slidThrough(edge, middle, 900, through).way
  assert.equal(slid({ x: 60, y: 420 }), undefined)
  assert.equal(slid({ x: 28, y: 400 }), 'w')
  assert.equal(slid({ x: 138, y: 304 }), 'n')
  assert.equal(slid({ x: 138, y: 304 }, { x: 72, y: 392 }), undefined)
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
    assert.equal(slid.way, undefined)
  }
})

test('a circle that would hide what was tapped or the notes beside it stands straight over them, or beside them on a low screen, and else at its usual place', () => {
  const usual = { x: 252, y: 612 }
  const note = (x: number, y: number) => ({
    left: x - 10,
    top: y - 20,
    right: x + 10,
    bottom: y + 20,
  })
  assert.deepEqual(standClear(usual, undefined, PHONE), usual)
  assert.deepEqual(standClear(usual, note(200, 300), PHONE), usual)
  // 32 pixels over the note's top are left in sight, and 138 is its own half.
  assert.deepEqual(standClear(usual, note(252, 600), PHONE), { x: 252, y: 410 })
  // The note is beside it, and the next one would be under it.
  assert.deepEqual(standClear(usual, note(60, 612), PHONE), { x: 252, y: 422 })
  const low = { left: 0, top: 0, right: 844, bottom: 390 }
  const atRight = { x: 706, y: 160 }
  assert.deepEqual(standClear(atRight, note(700, 200), low), { x: 456, y: 160 })
  const atLeft = { x: 138, y: 160 }
  assert.deepEqual(standClear(atLeft, note(140, 200), low), { x: 384, y: 160 })
  // In the middle it goes to the side that has the room.
  const inMiddle = { x: 422, y: 160 }
  const near = note(300, 200)
  assert.deepEqual(standClear(inMiddle, near, low), { x: 544, y: 160 })
})

test('where the notes beside it can’t be left in sight a circle keeps clear of what was tapped, and stays where it was on a screen too small for that', () => {
  const small = { left: 0, top: 0, right: 320, bottom: 568 }
  const usual = { x: 182, y: 336 }
  const high = { left: 172, top: 300, right: 192, bottom: 340 }
  assert.deepEqual(standClear(usual, high, small), { x: 182, y: 154 })
  const middle = { left: 172, top: 250, right: 192, bottom: 290 }
  assert.deepEqual(standClear(usual, middle, small), usual)
})

test('a circle over a window under the music goes down over the window from a note it would hide', () => {
  const overWindow = { x: 195, y: 247 }
  const first = { left: 110, top: 120, right: 130, bottom: 190 }
  assert.deepEqual(standClear(overWindow, first, PHONE), { x: 195, y: 360 })
})

test('a slide that turns on its way means the choice it is on then, and never the one it passed', () => {
  const at = { x: 200, y: 400 }
  const through = [
    { x: 230, y: 400 },
    { x: 270, y: 400 },
    { x: 254, y: 454 },
  ]
  // One that knows the way goes by its way from where it began, and one that
  // reads the circle by where it is: both are on what stands down right.
  assert.equal(slidThrough(at, at, 100, through).way, 'se')
  assert.equal(slidThrough(at, at, 900, through).way, 'se')
})

test('a tap is on an open circle as far out as its plate, and beside it from there', () => {
  const middle = { x: 200, y: 400 }
  assert.equal(isOnCircle({ x: 305, y: 400 }, middle), true)
  assert.equal(isOnCircle({ x: 200, y: 540 }, middle), false)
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

test('after the measure that is held is deleted, writing goes on in the one that takes its place', () => {
  const ode = setEditing(openScore(odeToJoy()), true)
  const last = { ...eventOf(0), measure: ode.score.measures.length - 1 }
  const writing = toggleNotes(select(ode, last))
  const deleted = madeAt(writing, 0, removeMeasures)
  assert.equal(deleted.score.measures.length, writing.score.measures.length - 1)
  assert.equal(deleted.mode.name, 'notes')
  assert.deepEqual([deleted.cursor.measure, deleted.cursor.tick], [0, 0])
  assert.deepEqual(deleted.selection?.head, eventOf(0))
})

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

// The words on the circle of what is selected, by their places.
function placesOf(editor: Editor): Record<string, string> {
  const chosen = kindSelected(editor)
  assert.ok(chosen)
  return Object.fromEntries(
    choicesFor(editor, chosen).flatMap(({ way, word }) =>
      way ? [[way, word]] : [],
    ),
  )
}

test('the circles of a note, of several notes, and of a measure have what they share in the same places', () => {
  const ode = openScore(odeToJoy())
  const note = { ...select(ode, eventOf(0)), mode: NORMAL }
  const same = { n: 'Higher', s: 'Lower', sw: 'Delete', se: 'More' }
  const lengths = { w: 'Shorter', e: 'Longer' }
  const copying = { nw: 'Paste', ne: 'Copy' }
  const several: Editor = {
    ...note,
    selection: { anchor: eventOf(0), head: eventOf(1), by: 'person' },
  }
  const measure = take(note, { kind: 'measure', verse: 1 })
  assert.deepEqual(placesOf(note), {
    ...same,
    ...lengths,
    nw: 'Flat',
    ne: 'Sharp',
  })
  assert.deepEqual(placesOf(several), { ...same, ...lengths, ...copying })
  assert.deepEqual(placesOf(measure), {
    ...same,
    w: 'Add before',
    e: 'Add after',
    ...copying,
  })
})

test('the middle of a circle names what is chosen, and takes its measure, then both hands, then itself again', () => {
  const mode = NORMAL
  let editor: Editor = {
    ...select(openScore(accompaniment()), eventOf(0)),
    mode,
  }
  const names = []
  for (let taps = 0; taps < 4; taps += 1) {
    const chosen = kindSelected(editor)
    assert.ok(chosen)
    const { name, next, takes } = takingOf(editor, chosen)
    names.push(`${name}, then ${next}`)
    editor = take(editor, takes)
  }
  assert.deepEqual(names, [
    'Rest, then measure',
    'Measure 1, then both hands',
    'Both hands, then rest',
    'Rest, then measure',
  ])
  assert.deepEqual(editor.selection?.head, eventOf(0))
})
