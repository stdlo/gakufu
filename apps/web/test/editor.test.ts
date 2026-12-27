import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  newScore,
  voiceAt,
  type EventRef,
  type Score,
  type Step,
} from '@gakufu/core'
import {
  move,
  openScore,
  paste,
  copy,
  pitchSteps,
  redo,
  remove,
  select,
  setBase,
  tie,
  toggleDot,
  toggleEntry,
  toggleTriplet,
  transpose,
  typeChordNote,
  typeNote,
  typeRest,
  undo,
  type Editor,
} from '../src/editor.ts'

function blank(measures = 2): Editor {
  return openScore(
    newScore({
      id: 'test',
      title: 'Test',
      instrument: 'recorder',
      key: { fifths: 1, mode: 'major' },
      time: { beats: 4, beatType: 4 },
      measures,
    }),
  )
}

// The first voice of a measure as 'G4:quarter' or 'r:half', chords
// joined with '+', a dot as '.', a triplet as '3', a tie as '~'.
function written(score: Score, measure: number): string[] {
  const voice = voiceAt(score, { part: 0, staff: 0, measure, voice: 0 })
  return voice.events.map((event) => {
    const names =
      event.notes
        .map((n) => n.step + ['bb', 'b', '', '#', '##'][n.alter + 2] + n.octave)
        .join('+') || 'r'
    const tie = event.notes.some((n) => n.tieToNext) ? '~' : ''
    const { base, dots, tuplet } = event.duration
    return `${names}:${base}${'.'.repeat(dots)}${tuplet ? '3' : ''}${tie}`
  })
}

function type(editor: Editor, ...steps: Step[]): Editor {
  let next = editor
  for (const step of steps) next = typeNote(next, step)
  return next
}

function eventOf(measure: number, event: number): EventRef {
  return { part: 0, staff: 0, measure, voice: 0, event }
}

test('letters typed in entry mode write a melody near the note before', () => {
  const editor = type(toggleEntry(blank()), 'G', 'A', 'B', 'C')
  assert.deepEqual(written(editor.score, 0), [
    'G4:quarter',
    'A4:quarter',
    'B4:quarter',
    'C5:quarter',
  ])
  assert.equal(editor.cursor.measure, 1)
  assert.equal(editor.cursor.tick, 0)
})

test('a typed letter takes the sharp its key signature gives it', () => {
  const editor = type(toggleEntry(blank()), 'E', 'F')
  assert.deepEqual(written(editor.score, 0), [
    'E5:quarter',
    'F#5:quarter',
    'r:half',
  ])
})

test('letters do nothing outside entry mode', () => {
  const before = blank()
  assert.equal(typeNote(before, 'G'), before)
})

test('a length chosen first applies to the notes typed after it', () => {
  let editor = toggleEntry(blank())
  editor = type(setBase(editor, 'half'), 'G')
  editor = type(toggleDot(setBase(editor, 'quarter')), 'A')
  editor = typeRest(setBase(editor, 'eighth'))
  assert.deepEqual(written(editor.score, 0), [
    'G4:half',
    'A4:quarter.',
    'r:eighth',
  ])
})

test('the arrow keys move the note just typed, and the next one follows it', () => {
  let editor = type(toggleEntry(blank()), 'G')
  editor = pitchSteps(editor, 2)
  editor = type(editor, 'C')
  assert.deepEqual(written(editor.score, 0), [
    'B4:quarter',
    'C5:quarter',
    'r:half',
  ])
})

test('shift and a letter stack a note onto the one just typed', () => {
  let editor = type(toggleEntry(blank()), 'G')
  editor = typeChordNote(editor, 'B')
  editor = typeChordNote(editor, 'D')
  assert.deepEqual(written(editor.score, 0), [
    'G4+B4+D5:quarter',
    'r:quarter',
    'r:half',
  ])
})

test('a triplet goes in as a group whose rests the next letters fill', () => {
  let editor = toggleTriplet(setBase(toggleEntry(blank()), 'eighth'))
  editor = type(editor, 'G')
  assert.deepEqual(written(editor.score, 0), [
    'G4:eighth3',
    'r:eighth3',
    'r:eighth3',
    'r:quarter',
    'r:half',
  ])
  editor = type(editor, 'A', 'B')
  assert.deepEqual(written(editor.score, 0), [
    'G4:eighth3',
    'A4:eighth3',
    'B4:eighth3',
    'r:quarter',
    'r:half',
  ])
})

test('the tie key in entry mode types the same note again, tied', () => {
  let editor = type(setBase(toggleEntry(blank()), 'half'), 'G')
  editor = tie(editor)
  assert.deepEqual(written(editor.score, 0), ['G4:half~', 'G4:half'])
})

test('backspace in entry mode takes back the note before the cursor', () => {
  let editor = type(toggleEntry(blank()), 'G', 'A')
  editor = remove(editor)
  assert.deepEqual(written(editor.score, 0), [
    'G4:quarter',
    'r:quarter',
    'r:half',
  ])
  assert.equal(editor.cursor.tick, 6720)
  editor = type(editor, 'B')
  assert.deepEqual(written(editor.score, 0), [
    'G4:quarter',
    'B4:quarter',
    'r:half',
  ])
})

test('undo and redo step through every change, selection included', () => {
  const typed = type(toggleEntry(blank()), 'G', 'A')
  const undone = undo(typed)
  assert.deepEqual(written(undone.score, 0), [
    'G4:quarter',
    'r:quarter',
    'r:half',
  ])
  assert.equal(undone.cursor.tick, 6720)
  const redone = redo(undone)
  assert.deepEqual(written(redone.score, 0), written(typed.score, 0))
  assert.deepEqual(written(undo(undo(typed)).score, 0), ['r:whole'])
})

test('a copied run of notes is pasted over what is at the selection', () => {
  let editor = toggleEntry(type(toggleEntry(blank()), 'G', 'A', 'B'))
  editor = select(select(editor, eventOf(0, 0)), eventOf(0, 2), true)
  editor = paste(select(copy(editor), eventOf(0, 3)))
  assert.deepEqual(written(editor.score, 0), [
    'G4:quarter',
    'A4:quarter',
    'B4:quarter',
    'G4:quarter',
  ])
  assert.deepEqual(written(editor.score, 1), [
    'A4:quarter',
    'B4:quarter',
    'r:half',
  ])
})

test('transposing with one note selected moves the whole score and its key', () => {
  const editor = transpose(toggleEntry(type(toggleEntry(blank()), 'G', 'B')), 2)
  assert.deepEqual(written(editor.score, 0), [
    'A4:quarter',
    'C#5:quarter',
    'r:half',
  ])
  assert.equal(editor.score.measures[0]?.key.fifths, 3)
})

test('transposing a run of notes moves only that run', () => {
  let editor = toggleEntry(type(toggleEntry(blank()), 'G', 'A', 'B'))
  editor = move(select(editor, eventOf(0, 1)), 'right', true)
  editor = transpose(editor, 12)
  assert.deepEqual(written(editor.score, 0), [
    'G4:quarter',
    'A5:quarter',
    'B5:quarter',
    'r:quarter',
  ])
  assert.equal(editor.score.measures[0]?.key.fifths, 1)
})
