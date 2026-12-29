// Going from one mode to another, and what a mode keeps while it is on.

import { cursorAt } from '@gakufu/core'
import { NORMAL, single, VIEW, withSelection, type Editor } from './editor.ts'

// Goes between viewing and editing. The selection stays.
export function setEditing(editor: Editor, editing: boolean): Editor {
  if (!editing) {
    return { ...withSelection(editor), mode: VIEW, notice: undefined }
  }
  return editor.mode.name === 'view'
    ? { ...editor, mode: NORMAL, notice: undefined }
    : editor
}

// Leaves a mode for Normal. Viewing stays viewing.
export function toNormal(editor: Editor): Editor {
  return editor.mode.name === 'view'
    ? editor
    : { ...withSelection(editor), mode: NORMAL }
}

// Notes mode starts at the selected event; leaving it keeps the
// selection.
export function toggleNotes(editor: Editor): Editor {
  if (editor.mode.name === 'notes') return toNormal(editor)
  const head = editor.selection?.head
  return {
    ...editor,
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

// Starts typing the words under the selected note, in the first verse.
export function enterLyrics(editor: Editor): Editor {
  return { ...withSelection(editor), mode: { name: 'lyrics', verse: 1 } }
}

// Goes to another verse of the words being typed.
export function setVerse(editor: Editor, verse: number): Editor {
  return editor.mode.name === 'lyrics'
    ? { ...editor, mode: { name: 'lyrics', verse } }
    : editor
}

// Starts typing the chord symbol over the selected note.
export function enterChords(editor: Editor): Editor {
  return { ...withSelection(editor), mode: { name: 'chords' } }
}
