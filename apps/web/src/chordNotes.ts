// One note of a chord: picked by a press on its head or by a key, and then
// changed, taken out, or added to without the chord's other notes.

import {
  cursorAt,
  editingRange,
  eventAt,
  eventAtCursor,
  instrumentRange,
  isRest,
  keyAlter,
  measureMetaAt,
  midiNumber,
  partAt,
  repitchNote,
  setNotes,
  staffPosition,
  stepInKey,
  tiedChain,
  transposePitch,
  type Cursor,
  type EventRef,
  type KeySignature,
  type Note,
  type Part,
  type Pitch,
} from '@gakufu/core'
import {
  commit,
  hasEvent,
  holdsSelecting,
  onHead,
  pickedNote,
  refuse,
  sameEvent,
  type Editor,
} from './editor.ts'
import { addToEvent, middleAt, pastMost } from './entry.ts'
import { atCursor, moveStaff, select } from './selection.ts'
import { inWords, type Told } from './pointer.ts'
import { withLengthOf } from './writingPlace.ts'

// Where the picked note is: its chord, and its place counted from the
// lowest. Two notes of a guitar's chord may be one pitch on two strings, so
// it is known by its place and never by its pitch.
type Picked = { at: EventRef; place: number; note: Note }

// Selects a chord with one of its notes picked, counted from the lowest,
// as a press on that note's head does. An event of one note or none is
// selected whole.
export function pick(editor: Editor, ref: EventRef, note: number): Editor {
  const chosen = select(editor, ref)
  const { selection } = chosen
  const count = hasEvent(editor.score, ref)
    ? eventAt(editor.score, ref).notes.length
    : 0
  if (!selection || count < 2 || note < 0 || note >= count) return chosen
  return {
    ...chosen,
    selection: { ...selection, picked: note },
    lastPitch: eventAt(editor.score, ref).notes[note],
  }
}

// Which of an event's notes a press on a line or space is on the head of,
// or nothing beside them. `lines` are the staff lines the notes are on,
// lowest note first, and `staffLine` the one that was pressed.
export function headAt(lines: number[], staffLine: number): number | undefined {
  const away = lines.map((line) => Math.abs(line - staffLine))
  const nearest = away.indexOf(Math.min(...away))
  return (away[nearest] ?? Infinity) <= 1 ? nearest : undefined
}

// Selects a note by its head while writing, for the next letter to be written
// over it.
export function pickToWriteOver(
  editor: Editor,
  ref: EventRef,
  note: number,
): Editor {
  return pick(withLengthOf(editor, ref), ref, note)
}

// Goes to a place while writing, for the next key to write there, over the
// event it has, as a finger does that is on no head.
export function goToWrite(editor: Editor, at: Cursor): Editor {
  const there = eventAtCursor(editor.score, at)
  return there
    ? atCursor(withLengthOf(editor, there), there)
    : { ...editor, cursor: at, selection: undefined }
}

// Selects what a press on the music is on. In Normal a press on the head
// of one note of a chord picks that note, one beside the heads or on a slash
// takes the event whole, and one on a rest says how a note is written there.
export function pressOn(
  editor: Editor,
  ref: EventRef,
  lines: number[],
  staffLine: number,
): Editor {
  if (editor.mode.name !== 'normal') return select(editor, ref)
  const isOnRest =
    hasEvent(editor.score, ref) && isRest(eventAt(editor.score, ref))
  if (isOnRest) {
    return refuse(
      select(editor, ref),
      inWords({
        keys: 'A rest. “Notes” writes a note there.',
        touch: 'A rest. “Piano keys” writes a note there.',
      }),
      'notes',
    )
  }
  const head = headAt(lines, staffLine)
  return head === undefined ? select(editor, ref) : pick(editor, ref, head)
}

// Selects what a finger's tap on the music is on, as a press does, but for a
// second tap on the note of a chord that is picked, which takes the chord
// whole: on a phone the heads are too close together to tap beside them.
export function tapOn(
  editor: Editor,
  ref: EventRef,
  lines: number[],
  staffLine: number,
): Editor {
  const tapped = pressOn(editor, ref, lines, staffLine)
  const before = pickedNote(editor)
  const now = pickedNote(tapped)
  const isAgain =
    before !== undefined &&
    now?.place === before.place &&
    sameEvent(before.at, now.at)
  return isAgain ? select(editor, ref) : tapped
}

const PICK_NEEDS_CHORD = 'Select one chord first.'

const PICK_ENDS_SELECTING: Told = {
  keys: 'Selecting takes whole chords. Esc, then pick a note.',
  touch: 'Selecting takes whole chords. “Stop” ends it.',
}

// The one chord that is selected, with how many notes it has, or nothing
// where a rest, one note, or several events are.
function chordSelected(
  editor: Editor,
): { head: EventRef; count: number } | undefined {
  const { selection, score } = editor
  const head = selection?.head
  if (!selection || !head || !sameEvent(selection.anchor, head)) {
    return undefined
  }
  const count = hasEvent(score, head) ? eventAt(score, head).notes.length : 0
  return count < 2 ? undefined : { head, count }
}

// Why picking one note does nothing: selecting is held on, or no one chord is
// selected.
export function pickNeeds(editor: Editor): string | undefined {
  if (holdsSelecting(editor)) return inWords(PICK_ENDS_SELECTING)
  return chordSelected(editor) ? undefined : PICK_NEEDS_CHORD
}

// The selected chord with the next of its notes picked, going up or down:
// from the whole chord the lowest going up and the highest going down, and
// nothing past either end. The writing cursor stays where it is, so that
// in Notes the next letter still goes after the chord.
function withNextPicked(
  editor: Editor,
  { head, count }: { head: EventRef; count: number },
  by: 1 | -1,
): Editor | undefined {
  const from = pickedNote(editor)?.place
  const first = by === 1 ? 0 : count - 1
  const next = from === undefined ? first : from + by
  if (!editor.selection || next < 0 || next >= count) return undefined
  return {
    ...editor,
    selection: { ...onHead(editor.selection), picked: next },
    lastPitch: eventAt(editor.score, head).notes[next],
  }
}

// Picks the next note of the selected chord, up or down, and past the last
// of them the whole chord again.
export function pickStep(editor: Editor, by: 1 | -1): Editor {
  const needs = pickNeeds(editor)
  const chord = chordSelected(editor)
  if (needs || !chord) return refuse(editor, needs ?? PICK_NEEDS_CHORD)
  return withNextPicked(editor, chord, by) ?? wholeChord(editor)
}

// The editor with the chord selected whole that one note was picked of.
export function wholeChord(editor: Editor): Editor {
  const { selection } = editor
  return selection ? { ...editor, selection: onHead(selection) } : editor
}

// Goes up or down through the notes of the selected chord, and past the
// last of them, or from anything else, on to the staff above or below.
export function stepThroughChord(editor: Editor, by: 1 | -1): Editor {
  const chord = holdsSelecting(editor) ? undefined : chordSelected(editor)
  const next = chord && withNextPicked(editor, chord, by)
  return next ?? moveStaff(editor, by === 1 ? -1 : 1)
}

function othersOf(editor: Editor, { at, place }: Picked): Note[] {
  return eventAt(editor.score, at).notes.filter((_, index) => index !== place)
}

function isOnLineOf(pitch: Pitch, notes: Note[]): boolean {
  return notes.some((note) => staffPosition(note) === staffPosition(pitch))
}

// The first pitch from one on, going up the key or down it, that is on no
// staff line or space these notes are on.
function freeFrom(
  pitch: Pitch,
  notes: Note[],
  key: KeySignature,
  direction: number,
): Pitch {
  return isOnLineOf(pitch, notes)
    ? freeFrom(stepInKey(pitch, direction, key), notes, key, direction)
    : pitch
}

export function isPitch(a: Pitch, b: Pitch): boolean {
  return a.step === b.step && a.alter === b.alter && a.octave === b.octave
}

// Why notes are not moved or added there: the part's instrument has not all of
// them.
export function pastRange(part: Part, pitches: Pitch[]): string | undefined {
  const midi = pitches.map(midiNumber)
  // The part's own notes are read only for a note its instrument has not
  // got, so that moving a note takes no longer in a long score.
  const has = instrumentRange(part)
  if (midi.every((note) => note >= has.lowest && note <= has.highest)) {
    return undefined
  }
  const { lowest, highest } = editingRange(part)
  if (midi.some((note) => note < lowest)) {
    return `A ${part.instrument} has no note that low.`
  }
  return midi.some((note) => note > highest)
    ? `A ${part.instrument} has no note that high.`
    : undefined
}

// Moves the picked note alone, with the pieces it is tied into, to a pitch
// that none of the chord's others is, and keeps it picked.
function repitchPicked(
  editor: Editor,
  { at, place }: Picked,
  pitch: Pitch,
): Editor {
  const past = pastRange(partAt(editor.score, at.part), [pitch])
  if (past) return refuse(editor, past)
  const score = tiedChain(editor.score, at).reduce(
    (moved, ref) => repitchNote(moved, ref, place, pitch),
    editor.score,
  )
  const picked = eventAt(score, at).notes.findIndex((note) =>
    isPitch(note, pitch),
  )
  return commit(editor, score, {
    lastPitch: pitch,
    selection: editor.selection && { ...onHead(editor.selection), picked },
  })
}

// Moves the picked note up or down the staff, over the lines and spaces that
// the chord's other notes are on, and as far as the instrument goes.
export function stepPicked(
  editor: Editor,
  picked: Picked,
  steps: number,
): Editor {
  const { score } = editor
  const { at, note } = picked
  const { key } = measureMetaAt(score, at.measure)
  const part = partAt(score, at.part)
  const others = othersOf(editor, picked)
  const direction = Math.sign(steps)
  // One step is tried whatever is there, to be refused in words.
  for (let left = Math.abs(steps); ; left -= 1) {
    const there = stepInKey(note, left * direction, key)
    const pitch = freeFrom(there, others, key, direction)
    if (left <= 1 || !pastRange(part, [pitch])) {
      return repitchPicked(editor, picked, pitch)
    }
  }
}

// Moves the picked note by an octave, and by one more where another note of
// the chord is there.
export function octavePicked(
  editor: Editor,
  picked: Picked,
  by: 1 | -1,
): Editor {
  const others = othersOf(editor, picked)
  const octave = { steps: 7 * by, semitones: 12 * by }
  let pitch = transposePitch(picked.note, octave)
  while (isOnLineOf(pitch, others)) pitch = transposePitch(pitch, octave)
  return repitchPicked(editor, picked, pitch)
}

// Sharpens or flattens the picked note by a semitone.
export function alterPicked(
  editor: Editor,
  picked: Picked,
  by: 1 | -1,
): Editor {
  const pitch = transposePitch(picked.note, { steps: 0, semitones: by })
  return othersOf(editor, picked).some((other) => isPitch(other, pitch))
    ? refuse(editor, 'The chord has that note already.')
    : repitchPicked(editor, picked, pitch)
}

export const NOTE_GONE: Told = {
  keys: 'Already gone. Click the chord, or go off it and back.',
  touch: 'Already gone. Tap the chord, or go off it and back.',
}

export const NOTE_GONE_IN_NOTES =
  'Already gone. Move, then Delete takes the note before.'

// Takes the picked note out of its chord, and out of the pieces it is tied
// into, and leaves the chord's other notes selected.
export function removePicked(editor: Editor, { at, place }: Picked): Editor {
  const score = tiedChain(editor.score, at).reduce(
    (left, ref) =>
      setNotes(
        left,
        ref,
        eventAt(left, ref).notes.filter((_, index) => index !== place),
      ),
    editor.score,
  )
  const changed = commit(editor, score, {})
  return {
    ...changed,
    selection: changed.selection && { ...changed.selection, landed: 'note' },
  }
}

// Why an event takes no more notes, when it has as many as its instrument
// sounds at once.
function fullAt(editor: Editor, at: EventRef): string | undefined {
  const { notes } = eventAt(editor.score, at)
  return pastMost(partAt(editor.score, at.part), notes.length + 1)
}

const ADDS_TO_ONE = 'A note is added to one note, chord, or rest: select one.'

// Adds a note to the selected event with a button, for a pointer: a third
// above the picked note or the top one, and on a rest a note in the middle
// of the staff. The new note is picked, unless selecting is held on, so that
// the next step moves it alone to where it belongs.
export function addAbove(editor: Editor): Editor {
  const { selection, score } = editor
  const head = selection?.head
  if (!selection || !head || !sameEvent(selection.anchor, head)) {
    return refuse(editor, ADDS_TO_ONE)
  }
  const full = fullAt(editor, head)
  if (full) return refuse(editor, full)
  const { notes } = eventAt(score, head)
  const { key } = measureMetaAt(score, head.measure)
  const under = notes[pickedNote(editor)?.place ?? notes.length - 1]
  const middle = middleAt(score, cursorAt(score, head))
  const pitch = under
    ? freeFrom(stepInKey(under, 2, key), notes, key, 1)
    : { ...middle, alter: keyAlter(key, middle.step) }
  const past = pastRange(partAt(score, head.part), [pitch])
  if (past) return refuse(editor, past)
  const added = addToEvent(editor, head, pitch)
  const at = added.selection
  if (!at || added.score === score) return added
  if (holdsSelecting(added)) return added
  const chord = eventAt(added.score, at.head).notes
  const picked = chord.findIndex((note) => isPitch(note, pitch))
  return chord.length > 1 ? { ...added, selection: { ...at, picked } } : added
}
