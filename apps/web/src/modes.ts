// Going from one mode to another, and what a mode keeps while it is on.

import { cursorAt, eventAt } from '@gakufu/core'
import {
  NORMAL,
  READING,
  selectedSpan,
  single,
  VIEW,
  withSelection,
  type Editor,
} from './editor.ts'
import { selectedRange } from './verseText.ts'

// Goes between viewing and editing. The selection stays.
export function setEditing(editor: Editor, editing: boolean): Editor {
  if (!editing) {
    return {
      ...withSelection(editor),
      mode: VIEW,
      notice: undefined,
      offer: undefined,
    }
  }
  return editor.mode.name === 'view'
    ? { ...editor, mode: NORMAL, notice: undefined, offer: undefined }
    : editor
}

export function isReading({ mode }: Pick<Editor, 'mode'>): boolean {
  return mode.name === 'view' && mode.reading === true
}

// Starts or stops reading, which is a way of viewing: while editing it
// changes nothing.
export function setReading(editor: Editor, reading: boolean): Editor {
  if (editor.mode.name !== 'view' || isReading(editor) === reading) {
    return editor
  }
  return { ...editor, mode: reading ? READING : VIEW }
}

// Leaves a mode for Normal. Viewing stays viewing.
export function toNormal(editor: Editor): Editor {
  return editor.mode.name === 'view'
    ? editor
    : { ...withSelection(editor), mode: NORMAL }
}

// Notes mode starts at the selected event; leaving it keeps the
// selection. On a note, the next one gets that note's length, so that writing
// another in its place changes the pitch and nothing after it.
export function toggleNotes(editor: Editor): Editor {
  if (editor.mode.name === 'notes') return toNormal(editor)
  const head = editor.selection?.head
  const there = head && eventAt(editor.score, head)
  const isOnNote = there !== undefined && there.notes.length > 0
  return {
    ...editor,
    duration: isOnNote
      ? { base: there.duration.base, dots: there.duration.dots }
      : editor.duration,
    mode: { name: 'notes', stacking: false },
    cursor: head ? cursorAt(editor.score, head) : editor.cursor,
    selection: single(head),
  }
}

export function isStacking({ mode }: Pick<Editor, 'mode'>): boolean {
  return mode.name === 'notes' && mode.stacking
}

// Turns stacking on or off in Notes mode.
export function toggleStacking(editor: Editor): Editor {
  const { mode } = editor
  if (mode.name !== 'notes') return editor
  return {
    ...editor,
    mode: { name: 'notes', stacking: !mode.stacking },
  }
}

// Starts typing the words under the selected note, in the first verse. From
// several measures all their notes are selected, with the box at the first of
// them. From one measure, which Measures always has, only its note is.
export function enterLyrics(editor: Editor): Editor {
  const selecting = withSelection(editor)
  const { first, last } = selectedSpan(selecting)
  const isOfMeasures = editor.mode.name === 'measures' && first !== last
  const range = isOfMeasures ? selectedRange(selecting) : undefined
  return {
    ...selecting,
    ...(range && { selection: { anchor: range.to, head: range.from } }),
    mode: { name: 'lyrics', verse: 1 },
  }
}

// Starts typing the chord symbol over the selected note.
export function enterChords(editor: Editor): Editor {
  return { ...withSelection(editor), mode: { name: 'chords' } }
}
