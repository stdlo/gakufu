// Selecting as a state with a name: held on by its key or its button, so
// that every move grows the selection, or reached by Shift with an arrow, a
// Shift-click, or a drag, which the next plain move ends.

import { eventAt, isRest } from '@gakufu/core'
import {
  holdsSelecting,
  MARKING,
  NORMAL,
  onHead,
  pickedNote,
  selected,
  selectedSpan,
  withSelection,
  type Editor,
  type Mode,
  type ModeName,
} from './editor.ts'
import { wholeChord } from './chordNotes.ts'
import { TEXT_BOXES } from './command.ts'
import { endComparing } from './comparing.ts'
import { measuresDetail } from './measures.ts'
import {
  endTyping,
  isMarking,
  isTyping,
  setEditing,
  toNormal,
} from './modes.ts'
import { countInWords } from './selection.ts'
import type { By } from './pointer.ts'

// Whether the status line says the editor is selecting: selecting is held
// on, or more than one note, rest, or measure is selected.
export function isSelecting(editor: Editor): boolean {
  const { mode, selection } = editor
  if (holdsSelecting(editor)) return true
  if (!selection) return false
  if (mode.name === 'measures') {
    return selection.anchor.measure !== selection.head.measure
  }
  return selected(editor).length > 1
}

// The mode with selecting no longer held on.
function released(mode: Mode): Mode {
  if (mode.name === 'normal') return mode.marking ? MARKING : NORMAL
  return mode.name === 'measures'
    ? { name: 'measures', staves: mode.staves }
    : mode
}

// Ends selecting, however it was reached, and leaves selected the note or
// the measure its far end was on.
export function endSelecting(editor: Editor): Editor {
  const { mode, selection } = editor
  return {
    ...editor,
    mode: released(mode),
    selection: selection && onHead(selection),
  }
}

// Holds selecting on from what is selected, which may be several notes
// already, or ends it when it is held on.
export function toggleSelecting(editor: Editor): Editor {
  const { mode } = editor
  if (mode.name !== 'normal' && mode.name !== 'measures') return editor
  if (holdsSelecting(editor)) return endSelecting(editor)
  const { selection } = withSelection(editor)
  return {
    ...editor,
    mode: { ...mode, selecting: true },
    // A note picked out of a chord is let go: the whole chord is selected.
    selection: selection && {
      ...onHead(selection),
      anchor: selection.anchor,
    },
  }
}

// Goes to Normal, as its button does, and from Normal itself to one selected
// note with selecting ended.
export function backToNormal(editor: Editor): Editor {
  return editor.mode.name === 'normal' ? endSelecting(editor) : toNormal(editor)
}

// Goes back one step: from one note of a chord to the whole chord, or else
// out of selecting, or else out of musical typing, or else from a mode or the
// marks to Normal, or else from editing to viewing, or else out of comparing the score with
// its page.
export function stepBack(editor: Editor): Editor {
  if (pickedNote(editor)) return wholeChord(editor)
  if (isSelecting(editor)) return endSelecting(editor)
  if (isTyping(editor)) return endTyping(editor)
  if (editor.mode.name === 'view') return endComparing(editor)
  return editor.mode.name === 'normal' && !isMarking(editor)
    ? setEditing(editor, false)
    : toNormal(editor)
}

const CHANGES_NOTES = 'length, hold, pitch, Copy, Delete'

// What each mode does to every selected note: a letter in Notes and a finger
// in Fingers are for one place.
const CHANGES: Record<ModeName, string> = {
  view: 'Copy',
  normal: CHANGES_NOTES,
  notes: 'pitch, marks, Copy',
  fingers: 'marks, Copy',
  lyrics: 'marks, Copy',
  chords: 'marks, Copy',
  measures: CHANGES_NOTES,
}

// What the status line says while selecting: how much is selected, what is
// done to all of it, and how selecting grows and ends, for the keys or for a
// finger.
export function selectingInWords(
  editor: Editor,
  by: By,
): { count: string; does: string; ends: string } | undefined {
  if (!isSelecting(editor)) return undefined
  const { name } = editor.mode
  // Escape leaves a text box.
  const isLeftByMoving = TEXT_BOXES.includes(name)
  const plainEnds = isLeftByMoving ? MOVE_ENDS[by] : ENDS[by]
  const ends = holdsSelecting(editor) ? HELD_ENDS[by] : plainEnds
  const does = (changes: string) => `To all: ${changes}.`
  if (name === 'measures') {
    const { first, last } = selectedSpan(editor)
    const measures = first === last ? 'measure' : 'measures'
    return {
      count: `${measures} ${measuresDetail(editor)}`,
      does: does(CHANGES[name]),
      ends,
    }
  }
  const events = selected(editor).map((ref) => eventAt(editor.score, ref))
  const hasNotes = events.some((event) => !isRest(event))
  return {
    count: countInWords(events),
    does: does(hasNotes || name !== 'normal' ? CHANGES[name] : 'Copy, Delete'),
    ends,
  }
}

const HELD_ENDS = {
  keys: 'H or L takes more. Esc ends.',
  touch: 'Tap a note: all up to it.',
}

const ENDS = {
  keys: 'Esc or a move ends.',
  touch: 'Tap one note to end.',
}

const MOVE_ENDS = { ...ENDS, keys: 'A move ends.' }
