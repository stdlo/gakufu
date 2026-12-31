import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  begun,
  changed,
  joined,
  moved,
  named,
  redone,
  split,
  stretched,
  undone,
  withNote,
  without,
  withSure,
  type TakeNote,
} from '../src/index.ts'

const C = { id: 1, midi: 60, start: 1, end: 1.5 }
const E = { id: 2, midi: 64, start: 2, end: 3, isUnsure: true }
const G = { id: 3, midi: 67, start: 3, end: 3.25 }
const NOTES: TakeNote[] = [C, E, G]

test('notes moved together stop where the first of them is at the start of the take', () => {
  assert.deepEqual(
    moved(NOTES, new Set([1, 2]), { semitones: 1, seconds: -4 }),
    [
      { id: 1, midi: 61, start: 0, end: 0.5 },
      { id: 2, midi: 65, start: 1, end: 2 },
      G,
    ],
  )
})

test('notes moved together stop at the end of the piano', () => {
  const high = moved(NOTES, new Set([2, 3]), { semitones: 60, seconds: 0 })
  assert.deepEqual(
    high.map(({ midi }) => midi),
    [60, 105, 108],
  )
})

test('a note is stretched at either end, and never to nothing', () => {
  assert.deepEqual(stretched(NOTES, new Set([1]), 'end', 0.25), [
    { ...C, end: 1.75 },
    E,
    G,
  ])
  assert.deepEqual(stretched(NOTES, new Set([1]), 'start', 9), [
    { ...C, start: 1.47 },
    E,
    G,
  ])
})

test('a note is split at the time given, or in its middle when that is elsewhere', () => {
  const halves = [
    { id: 2, midi: 64, start: 2, end: 2.25 },
    { id: 4, midi: 64, start: 2.25, end: 3 },
  ]
  assert.deepEqual(split(NOTES, new Set([2]), 2.25), [C, ...halves, G])
  assert.deepEqual(
    split(NOTES, new Set([2]), 9).map(({ start }) => start),
    [1, 2, 2.5, 3],
  )
})

test('notes are joined at the pitch of the longest', () => {
  assert.deepEqual(joined(NOTES, new Set([1, 2])), {
    notes: [{ id: 1, midi: 64, start: 1, end: 3 }, G],
    id: 1,
  })
})

test('one note alone is joined with the next, and the last with none', () => {
  assert.deepEqual(joined(NOTES, new Set([2]))?.notes, [
    C,
    { id: 2, midi: 64, start: 2, end: 3.25 },
  ])
  assert.equal(joined(NOTES, new Set([3])), undefined)
})

test('a note is added in its place, and others are deleted', () => {
  const added = withNote(NOTES, { midi: 62, start: 1.5, end: 1.8 })
  assert.equal(added.id, 4)
  assert.deepEqual(
    without(added.notes, new Set([1, 3])).map(({ id }) => id),
    [4, 2],
  )
})

test('a note said to be right is no longer doubted, and stays as it is', () => {
  assert.deepEqual(withSure(NOTES, new Set([2])), [
    C,
    { id: 2, midi: 64, start: 2, end: 3 },
    G,
  ])
})

test('a change that changes no note gives the very notes there were', () => {
  const brief = [{ id: 1, midi: 60, start: 0, end: 0.03 }]
  const one = new Set([1])
  assert.equal(moved(brief, one, { semitones: 0, seconds: -1 }), brief)
  assert.equal(stretched(brief, one, 'start', -1), brief)
  assert.equal(stretched(brief, one, 'end', -1), brief)
  assert.equal(split(brief, one, 0), brief)
  assert.equal(withSure(brief, one), brief)
})

test('a change in which every field is as it was leaves the history as it is', () => {
  const notes = [C]
  type Titled = { title: string; notes: TakeNote[]; key?: string }
  const first = begun<Titled>({ title: '', notes, key: 'C' })
  const third = changed(first, { title: 'A', notes, key: 'C' })
  const back = undone(third)
  assert.equal(changed(back, { title: '', notes, key: 'C' }), back)
  assert.equal(redone(back).now.title, 'A')
  // One that has a field less is another.
  assert.notEqual(changed(third, { title: 'A', notes }), third)
})

test('undo goes back a step at a time and redo forward, until another change', () => {
  const first = begun(named([{ midi: 60, start: 0, end: 1 }]))
  const up = moved(first.now, new Set([1]), { semitones: 1, seconds: 0 })
  const second = changed(first, up)
  const third = changed(second, [])
  const back = undone(undone(third))
  assert.equal(back.now[0]?.midi, 60)
  assert.equal(redone(back).now[0]?.midi, 61)
  assert.deepEqual(redone(redone(back)), third)
  const other = changed(undone(third), first.now)
  assert.equal(redone(other), other)
  assert.equal(undone(first), first)
})
