import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  eventAt,
  newScore,
  odeToJoy,
  setClef,
  setLyric,
  setRecorderSize,
  setTime,
  voiceAt,
  type EventRef,
  type Score,
  type Step,
} from '@gakufu/core'
import {
  addMeasure,
  changeInstrument,
  changeRecorderSize,
  cut,
  copy,
  pitchAlter,
  pitchOctave,
  pitchSteps,
  remove,
  removeMeasures,
  showRecorderSystem,
  slur,
  transpose,
} from '../src/changes.ts'
import {
  apply,
  display,
  move,
  openScore,
  redo,
  select,
  selectMeasure,
  setEditing,
  setVoice,
  toggleChordEntry,
  toggleEntry,
  undo,
  type Editor,
} from '../src/editor.ts'
import {
  insertNotes,
  moveOn,
  paste,
  pickOnNeck,
  setBase,
  tie,
  toggleDot,
  toggleTriplet,
  typeChordNote,
  typeLetter,
  typeNote,
  typeRest,
} from '../src/entry.ts'

// A new score for a soprano recorder, in G.
function sopranoScore(measures: number): Score {
  return newScore({
    id: 'test',
    title: 'Test',
    instrument: 'recorder',
    key: { fifths: 1, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures,
  })
}

// An alto recorder score: one staff in a plain treble clef, so a typed
// note is stored at the pitch its place on the staff reads.
function blank(measures = 2): Editor {
  const alto = setRecorderSize(sopranoScore(measures), 0, 'alto')
  assert.ok(alto)
  return openScore(alto)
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

test('in chord entry, letters pile up into one chord until the cursor moves on', () => {
  let editor = toggleChordEntry(toggleEntry(blank()))
  for (const step of ['G', 'B', 'D'] as const) editor = typeLetter(editor, step)
  assert.deepEqual(written(editor.score, 0), [
    'G4+B4+D5:quarter',
    'r:quarter',
    'r:half',
  ])
  editor = moveOn(editor)
  for (const step of ['A', 'C'] as const) editor = typeLetter(editor, step)
  assert.deepEqual(written(editor.score, 0), [
    'G4+B4+D5:quarter',
    'A4+C5:quarter',
    'r:half',
  ])
})

test('with chord entry off again, each letter is the next note', () => {
  let editor = toggleChordEntry(toggleEntry(blank()))
  editor = typeLetter(typeLetter(editor, 'G'), 'B')
  editor = toggleChordEntry(editor)
  editor = typeLetter(typeLetter(editor, 'A'), 'B')
  assert.deepEqual(written(editor.score, 0), [
    'G4+B4:quarter',
    'A4:quarter',
    'B4:quarter',
    'r:quarter',
  ])
})

test('a chord piled up at the end of the score is followed by a new measure', () => {
  let editor = setBase(toggleChordEntry(toggleEntry(blank(1))), 'whole')
  editor = typeLetter(typeLetter(editor, 'G'), 'B')
  editor = typeLetter(moveOn(editor), 'A')
  assert.deepEqual(written(editor.score, 0), ['G4+B4:whole'])
  assert.deepEqual(written(editor.score, 1), ['A4:whole'])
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

test('a dot goes on the selected note itself, whatever length is chosen', () => {
  let editor = type(setBase(toggleEntry(blank()), 'half'), 'G')
  editor = toggleEntry(setBase(editor, 'eighth'))
  editor = toggleDot(select(editor, eventOf(0, 0)))
  assert.deepEqual(written(editor.score, 0), ['G4:half.', 'r:quarter'])
})

test('a plain length typed inside a triplet becomes a note of the triplet', () => {
  let editor = toggleTriplet(setBase(toggleEntry(blank()), 'eighth'))
  editor = type(editor, 'G')
  editor = type(toggleTriplet(editor), 'A')
  assert.deepEqual(written(editor.score, 0), [
    'G4:eighth3',
    'A4:eighth3',
    'r:eighth3',
    'r:quarter',
    'r:half',
  ])
})

test('a length too long for the triplet under the cursor changes nothing', () => {
  let editor = toggleTriplet(setBase(toggleEntry(blank()), 'eighth'))
  editor = type(editor, 'G')
  const before = editor.score
  editor = type(setBase(editor, 'half'), 'A')
  assert.equal(editor.score, before)
})

test('the second voice is entered beside the first, from the same beat', () => {
  let editor = type(setBase(toggleEntry(blank()), 'half'), 'G', 'A')
  editor = setVoice(select(editor, eventOf(0, 1)), 1)
  editor = type(setBase(editor, 'half'), 'E')
  const second = editor.score.parts[0]?.staves[0]?.measures[0]?.voices[1]
  assert.deepEqual(
    second?.events.map((event) => [
      event.notes.map((n) => n.step + n.octave).join(),
      event.duration.base,
    ]),
    [
      ['', 'half'],
      ['E4', 'half'],
    ],
  )
  assert.deepEqual(written(editor.score, 0), ['G4:half', 'A4:half'])
})

test('a note cut by a barline moves whole, and stays tied', () => {
  let editor = type(toggleEntry(blank()), 'G', 'G', 'G')
  editor = type(setBase(editor, 'half'), 'A')
  editor = pitchSteps(editor, 1)
  assert.deepEqual(written(editor.score, 0), [
    'G4:quarter',
    'G4:quarter',
    'G4:quarter',
    'B4:quarter~',
  ])
  assert.deepEqual(written(editor.score, 1), [
    'B4:quarter',
    'r:quarter',
    'r:half',
  ])
})

test('the tie key writes after the selected note, not over it', () => {
  let editor = type(setBase(toggleEntry(blank()), 'half'), 'G')
  editor = move(editor, 'left')
  editor = tie(setBase(editor, 'quarter'))
  assert.deepEqual(written(editor.score, 0), [
    'G4:half~',
    'G4:quarter',
    'r:quarter',
  ])
})

test('paste in entry mode writes at the cursor', () => {
  let editor = type(toggleEntry(blank()), 'G', 'A')
  editor = copy(select(toggleEntry(editor), eventOf(0, 0)))
  editor = paste({
    ...toggleEntry(editor),
    cursor: { ...editor.cursor, tick: 13440 },
  })
  assert.deepEqual(written(editor.score, 0), [
    'G4:quarter',
    'A4:quarter',
    'G4:quarter',
    'r:quarter',
  ])
})

test('a note typed after selecting another staff starts near its middle', () => {
  const piano = openScore(
    newScore({
      id: 'test',
      title: 'Test',
      instrument: 'piano',
      key: { fifths: 0, mode: 'major' },
      time: { beats: 4, beatType: 4 },
      measures: 1,
    }),
  )
  let editor = pitchOctave(type(toggleEntry(piano), 'C'), 1)
  editor = select(editor, { part: 0, staff: 1, measure: 0, voice: 0, event: 0 })
  editor = type(editor, 'C')
  const bass = editor.score.parts[0]?.staves[1]?.measures[0]?.voices[0]
  assert.deepEqual(bass?.events[0]?.notes, [{ step: 'C', alter: 0, octave: 3 }])
})

test('sharpening the selected note keeps its place on the staff', () => {
  const editor = pitchAlter(type(toggleEntry(blank()), 'G'), 1)
  assert.deepEqual(written(editor.score, 0), [
    'G#4:quarter',
    'r:quarter',
    'r:half',
  ])
})

test('the slur key joins the first and last notes of the selection', () => {
  let editor = toggleEntry(type(toggleEntry(blank()), 'G', 'A', 'B'))
  editor = slur(select(select(editor, eventOf(0, 0)), eventOf(0, 2), true))
  assert.equal(eventAt(editor.score, eventOf(0, 0)).slurStart, true)
  assert.equal(eventAt(editor.score, eventOf(0, 2)).slurEnd, true)
})

test('cut leaves rests behind and keeps the notes for pasting', () => {
  let editor = toggleEntry(type(toggleEntry(blank()), 'G', 'A'))
  editor = cut(select(select(editor, eventOf(0, 0)), eventOf(0, 1), true))
  assert.deepEqual(written(editor.score, 0), [
    'r:quarter',
    'r:quarter',
    'r:half',
  ])
  editor = paste(select(editor, eventOf(1, 0)))
  assert.deepEqual(written(editor.score, 1), [
    'G4:quarter',
    'A4:quarter',
    'r:half',
  ])
})

test('a measure is added after the selected one, and removed again', () => {
  let editor = toggleEntry(type(toggleEntry(blank()), 'G'))
  editor = addMeasure(editor, 'after')
  assert.equal(editor.score.measures.length, 3)
  assert.deepEqual(written(editor.score, 1), ['r:whole'])
  editor = removeMeasures(select(editor, eventOf(1, 0)))
  assert.equal(editor.score.measures.length, 2)
  assert.deepEqual(written(editor.score, 0), [
    'G4:quarter',
    'r:quarter',
    'r:half',
  ])
  assert.deepEqual(editor.selection?.head, eventOf(1, 0))
})

test('a chord from the chord panel goes in at the selected note', () => {
  const editor = insertNotes(
    select(blank(), eventOf(0, 0)),
    [
      { step: 'G', alter: 0, octave: 4 },
      { step: 'B', alter: 0, octave: 4 },
      { step: 'D', alter: 0, octave: 5 },
    ],
    'recorder',
  )
  assert.deepEqual(written(editor.score, 0), [
    'G4+B4+D5:quarter',
    'r:quarter',
    'r:half',
  ])
})

test('a selected note that an edit removes leaves the selection on a real one', () => {
  const waltz = openScore(
    newScore({
      id: 'test',
      title: 'Test',
      instrument: 'recorder',
      key: { fifths: 0, mode: 'major' },
      time: { beats: 3, beatType: 4 },
      measures: 1,
    }),
  )
  const onSecondRest = select(waltz, eventOf(0, 1))
  const editor = apply(onSecondRest, (score) =>
    setTime(score, 0, { beats: 4, beatType: 4 }),
  )
  assert.deepEqual(written(editor.score, 0), ['r:whole'])
  assert.deepEqual(editor.selection?.head, eventOf(0, 0))
})

test('a key press the score refuses says why, and the next change clears it', () => {
  let editor = toggleTriplet(setBase(toggleEntry(blank()), 'eighth'))
  editor = type(editor, 'G')
  editor = type(setBase(editor, 'half'), 'A')
  assert.equal(editor.notice, "That length doesn't fit here.")
  editor = type(setBase(editor, 'eighth'), 'A')
  assert.equal(editor.notice, undefined)
})

test('a plain note as long as a triplet, typed on its first note, replaces it', () => {
  let editor = toggleTriplet(setBase(toggleEntry(blank()), 'eighth'))
  editor = type(editor, 'G')
  editor = { ...editor, cursor: { ...editor.cursor, tick: 0 } }
  editor = type(setBase(editor, 'quarter'), 'A')
  assert.deepEqual(written(editor.score, 0), [
    'A4:quarter',
    'r:quarter',
    'r:half',
  ])
})

test('a length key on a selected triplet note keeps it in its triplet', () => {
  let editor = toggleTriplet(setBase(toggleEntry(blank()), 'eighth'))
  editor = toggleEntry(type(editor, 'G'))
  editor = setBase(select(editor, eventOf(0, 1)), 'quarter')
  assert.deepEqual(written(editor.score, 0), [
    'G4:eighth3',
    'r:quarter3',
    'r:quarter',
    'r:half',
  ])
})

test('one copied triplet note is pasted as a whole triplet', () => {
  let editor = toggleTriplet(setBase(toggleEntry(blank()), 'eighth'))
  editor = copy(select(toggleEntry(type(editor, 'G')), eventOf(0, 0)))
  editor = paste(select(editor, eventOf(1, 0)))
  assert.deepEqual(written(editor.score, 1), [
    'G4:eighth3',
    'r:eighth3',
    'r:eighth3',
    'r:quarter',
    'r:half',
  ])
})

test('the tie key on a note cut by a barline ties its last piece onward', () => {
  let editor = type(toggleEntry(blank()), 'G', 'G', 'G')
  editor = type(setBase(editor, 'half'), 'A')
  editor = tie(setBase(editor, 'quarter'))
  assert.deepEqual(written(editor.score, 0), [
    'G4:quarter',
    'G4:quarter',
    'G4:quarter',
    'A4:quarter~',
  ])
  assert.deepEqual(written(editor.score, 1), [
    'A4:quarter~',
    'A4:quarter',
    'r:half',
  ])
})

test('backspace in an empty second voice does nothing', () => {
  const editor = setVoice(toggleEntry(blank()), 1)
  assert.equal(remove(editor).score, editor.score)
})

test('a score with notes opens for viewing, and viewing changes nothing', () => {
  const written = type(toggleEntry(blank()), 'G')
  const viewing = openScore(written.score)
  assert.equal(viewing.mode, 'view')
  const pressed = pitchSteps(viewing, 1)
  assert.equal(pressed.score, viewing.score)
  assert.equal(pressed.notice, 'Viewing only: press E to edit.')
})

test('editing is turned on and off again, and the selection stays', () => {
  const viewing = openScore(type(toggleEntry(blank()), 'G').score)
  const editing = setEditing(viewing, true)
  assert.equal(editing.mode, 'select')
  assert.deepEqual(editing.selection, viewing.selection)
  const moved = pitchSteps(editing, 1)
  assert.notEqual(moved.score, editing.score)
  assert.equal(setEditing(moved, false).mode, 'view')
})

test('a part changed to an alto in note entry takes the next note beside the moved one', () => {
  let editor = type(toggleEntry(openScore(sopranoScore(1))), 'G')
  assert.deepEqual(written(editor.score, 0), [
    'G5:quarter',
    'r:quarter',
    'r:half',
  ])
  editor = type(changeRecorderSize(editor, 'alto'), 'A')
  assert.deepEqual(written(editor.score, 0), [
    'G4:quarter',
    'A4:quarter',
    'r:half',
  ])
  assert.deepEqual(written(undo(undo(editor)).score, 0), [
    'G5:quarter',
    'r:quarter',
    'r:half',
  ])
})

test('a fingering system chosen while viewing moves no note and keeps undo whole', () => {
  let editor = type(toggleEntry(openScore(sopranoScore(1))), 'G')
  editor = changeRecorderSize(editor, 'alto')
  editor = showRecorderSystem(setEditing(editor, false), 'german')
  assert.deepEqual(editor.score.parts[0]?.recorder, {
    size: 'alto',
    system: 'german',
  })
  assert.deepEqual(written(editor.score, 0), [
    'G4:quarter',
    'r:quarter',
    'r:half',
  ])
  const undone = undo(setEditing(editor, true))
  assert.deepEqual(undone.score.parts[0]?.recorder, {
    size: 'soprano',
    system: 'german',
  })
  assert.deepEqual(written(undone.score, 0), [
    'G5:quarter',
    'r:quarter',
    'r:half',
  ])
})

test('the measure key selects every note of the measure in its voice', () => {
  const typed = type(toggleEntry(blank()), 'G', 'A', 'B', 'C', 'D')
  const editor = selectMeasure(select(typed, eventOf(0, 2)))
  assert.deepEqual(editor.selection, {
    anchor: eventOf(0, 0),
    head: eventOf(0, 3),
  })
  // Note entry writes at one place, so a wider selection leaves it.
  assert.equal(editor.mode, 'select')
  const whole = selectMeasure(select(openScore(sopranoScore(1)), eventOf(0, 0)))
  assert.equal(whole.selection?.anchor, whole.selection?.head)
})

test('a piano part made a recorder part reads the same, and undo brings the piano back', () => {
  const piano = newScore({
    id: 'test',
    title: 'Test',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 2,
  })
  let editor = copy(type(toggleEntry(openScore(piano)), 'G'))
  // The selection and the cursor are on the lower staff, which goes.
  editor = select(editor, { part: 0, staff: 1, measure: 1, voice: 0, event: 0 })
  editor = changeInstrument(editor, 'recorder')
  assert.equal(editor.score.parts[0]?.staves.length, 1)
  assert.deepEqual(written(editor.score, 0), [
    'G5:quarter',
    'r:quarter',
    'r:half',
  ])
  assert.deepEqual(editor.selection?.head, eventOf(1, 0))
  assert.deepEqual(
    [editor.cursor.staff, editor.cursor.measure, editor.cursor.tick],
    [0, 1, 0],
  )
  assert.deepEqual(editor.clipboard, [])
  const undone = undo(editor)
  assert.equal(undone.score.parts[0]?.instrument, 'piano')
  assert.deepEqual(written(undone.score, 0), [
    'G4:quarter',
    'r:quarter',
    'r:half',
  ])
})

test('a part made a recorder part says how many notes the recorder cannot play', () => {
  const piano = newScore({
    id: 'test',
    title: 'Test',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 1,
  })
  let editor = pitchOctave(type(toggleEntry(openScore(piano)), 'A'), -1)
  editor = changeInstrument(type(editor, 'C'), 'recorder')
  assert.deepEqual(written(editor.score, 0), [
    'A4:quarter',
    'C5:quarter',
    'r:half',
  ])
  assert.equal(
    editor.notice,
    'Now a recorder part. 1 note is out of its range.',
  )
})

test('a piano part with notes in its lower staff says why it stays a piano part', () => {
  const editor = setEditing(openScore(odeToJoy()), true)
  const refused = changeInstrument(editor, 'guitar')
  assert.equal(refused.score, editor.score)
  assert.equal(
    refused.notice,
    'The lower staff has notes or markings, and a recorder or guitar ' +
      'part has one staff. Move or delete them first.',
  )
})

test('a recorder command on another instrument says why it does nothing', () => {
  const piano = setEditing(openScore(odeToJoy()), true)
  const refused = changeRecorderSize(piano, 'alto')
  assert.equal(refused.score, piano.score)
  assert.equal(refused.notice, 'This part is not a recorder part.')
  assert.equal(
    showRecorderSystem(piano, 'german').notice,
    'This part is not a recorder part.',
  )
})

test('a recorder part that changes clef says why it cannot change recorder', () => {
  const mixed = setClef(
    sopranoScore(2),
    { part: 0, staff: 0, measure: 1 },
    'treble',
  )
  const editor = setEditing(openScore(mixed), true)
  const refused = changeRecorderSize(editor, 'alto')
  assert.equal(refused.score, editor.score)
  assert.equal(
    refused.notice,
    'This part changes clef along the way. Give it one clef first.',
  )
})

test('how a score is shown changes while viewing, and undo does not bring the old look back', () => {
  let editor = setEditing(
    openScore(type(toggleEntry(blank()), 'G').score),
    true,
  )
  editor = pitchSteps(editor, 1)
  editor = display(setEditing(editor, false), (score) => ({
    ...score,
    title: 'Shown',
  }))
  assert.equal(editor.score.title, 'Shown')
  const undone = undo(setEditing(editor, true))
  assert.deepEqual(written(undone.score, 0), [
    'G4:quarter',
    'r:quarter',
    'r:half',
  ])
  assert.equal(undone.score.title, 'Shown')
})

test('undo and cut change nothing while viewing', () => {
  let editor = setEditing(
    openScore(type(toggleEntry(blank()), 'G').score),
    true,
  )
  editor = setEditing(pitchSteps(editor, 1), false)
  assert.equal(undo(editor).score, editor.score)
  const copied = cut(editor)
  assert.equal(copied.score, editor.score)
  assert.equal(copied.clipboard.length, 1)
})

const A3_ON_THIRD = {
  step: 'A',
  alter: 0,
  octave: 3,
  string: 3,
  fret: 2,
} as const
const D4_ON_SECOND = {
  step: 'D',
  alter: 0,
  octave: 4,
  string: 2,
  fret: 3,
} as const

function guitar(): Editor {
  return openScore(
    newScore({
      id: 'test',
      title: 'Test',
      instrument: 'guitar',
      key: { fifths: 0, mode: 'major' },
      time: { beats: 4, beatType: 4 },
      measures: 1,
    }),
  )
}

test('a note picked on the neck replaces the note a selected chord has on that string', () => {
  let editor = insertNotes(
    setBase(select(guitar(), eventOf(0, 0)), 'whole'),
    [A3_ON_THIRD, D4_ON_SECOND],
    'guitar',
  )
  editor = apply(editor, (score) => setLyric(score, eventOf(0, 0), 1, 'la'))
  const c4OnSecond = {
    step: 'C',
    alter: 0,
    octave: 4,
    string: 2,
    fret: 1,
  } as const
  editor = pickOnNeck(editor, c4OnSecond, (note) => note.string === 2)
  const event = eventAt(editor.score, eventOf(0, 0))
  assert.deepEqual(event.notes, [A3_ON_THIRD, c4OnSecond])
  assert.deepEqual(event.duration, { base: 'whole', dots: 0 })
  assert.deepEqual(event.lyrics, [{ verse: 1, text: 'la' }])
})

test('a note picked on the neck in note entry is written at the cursor', () => {
  const editor = pickOnNeck(toggleEntry(guitar()), A3_ON_THIRD, () => false)
  assert.deepEqual(eventAt(editor.score, eventOf(0, 0)).notes, [A3_ON_THIRD])
  assert.equal(editor.cursor.tick, 6720)
})
