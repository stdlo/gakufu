// Going from one mode to another, and what a mode keeps while it is on.

import { eventAt } from '@gakufu/core'
import { endComparing } from './comparing.ts'
import {
  byApp,
  NORMAL,
  NOTES,
  READING,
  selectedSpan,
  VIEW,
  withSelection,
  type EditingMode,
  type Editor,
} from './editor.ts'
import { pressedBy } from './pointer.ts'
import { openVerseText, selectedRange } from './verseText.ts'
import { afterEvent, toWritingPlace, withLengthOf } from './writingPlace.ts'

// Goes between viewing and editing, which starts in the mode for what a
// finger has touched. The selection stays.
export function setEditing(editor: Editor, editing: boolean): Editor {
  if (!editing) {
    return {
      ...withSelection(editor),
      mode: VIEW,
      notice: undefined,
      offer: undefined,
    }
  }
  if (editor.mode.name !== 'view') return editor
  const mode = editor.mode.touched ?? NORMAL
  return { ...editor, mode, notice: undefined, offer: undefined }
}

// Keeps what a finger has touched while viewing, as the mode that changes it.
export function touch(editor: Editor, touched: EditingMode): Editor {
  return editor.mode.name === 'view'
    ? { ...editor, mode: { name: 'view', touched } }
    : editor
}

// Lets go of what a finger has touched. Nobody is at it then, so writing goes over
// nothing there.
export function untouch(editor: Editor): Editor {
  return editor.mode.name === 'view' && editor.mode.touched
    ? { ...byApp(editor), mode: VIEW }
    : editor
}

export function isReading({ mode }: Pick<Editor, 'mode'>): boolean {
  return mode.name === 'view' && mode.reading === true
}

// Starts or stops reading, which is a way of viewing: while editing it
// changes nothing. A score that is read is no longer compared with its page.
export function setReading(editor: Editor, reading: boolean): Editor {
  if (editor.mode.name !== 'view' || isReading(editor) === reading) {
    return editor
  }
  return reading
    ? { ...endComparing(editor), mode: READING }
    : { ...editor, mode: VIEW }
}

// Leaves a mode for Normal. Viewing stays viewing.
export function toNormal(editor: Editor): Editor {
  return editor.mode.name === 'view'
    ? editor
    : { ...withSelection(editor), mode: NORMAL }
}

// Notes mode starts where `toWritingPlace` has it, and leaving it keeps the
// selection.
export function toggleNotes(editor: Editor): Editor {
  if (editor.mode.name === 'notes') return toNormal(editor)
  return { ...toWritingPlace(editor), mode: NOTES }
}

// Notes mode after the selected note or rest, with what is written going in
// between it and the next note.
export function writeAfter(editor: Editor): Editor {
  const head = editor.selection?.head
  if (!head) return { ...editor, mode: NOTES }
  const { selection, ...after } = afterEvent(withLengthOf(editor, head), head)
  return {
    ...after,
    selection: selection && { ...selection, ahead: 'moved' },
    mode: NOTES,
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
    mode: { ...mode, stacking: !mode.stacking },
  }
}

export function isTyping({ mode }: Pick<Editor, 'mode'>): boolean {
  return mode.name === 'notes' && mode.typing === true
}

// Has the letters of a computer's keyboard be a piano's keys in Notes mode, or
// ends that. Notes stays on.
export function toggleTyping(editor: Editor): Editor {
  if (isTyping(editor)) return endTyping(editor)
  const { mode } = editor
  const writing = mode.name === 'notes' ? editor : toggleNotes(editor)
  return writing.mode.name === 'notes'
    ? { ...writing, mode: { ...writing.mode, typing: true } }
    : writing
}

export function endTyping(editor: Editor): Editor {
  return isTyping(editor)
    ? { ...editor, mode: { name: 'notes', stacking: isStacking(editor) } }
    : editor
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
    ...(range && {
      selection: { anchor: range.to, head: range.from, by: 'app' },
    }),
    mode: { name: 'lyrics', verse: 1 },
  }
}

// Starts typing words. A finger has the verses as text at a note with no word,
// since a verse is begun there, and the box for one word at a note that has
// one, to mend it.
export function startWords(editor: Editor): Editor {
  const { selection, score } = withSelection(editor)
  const hasWord =
    selection !== undefined &&
    eventAt(score, selection.head).lyrics !== undefined
  return pressedBy() === 'touch' && !hasWord
    ? openVerseText(editor)
    : enterLyrics(editor)
}

// Starts typing the chord symbol over the selected note.
export function enterChords(editor: Editor): Editor {
  return { ...withSelection(editor), mode: { name: 'chords' } }
}
