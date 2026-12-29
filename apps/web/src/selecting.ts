// Selecting as a state with a name: held on by its key or its button, so
// that every move grows the selection, or reached by Shift with an arrow, a
// Shift-click, or a drag, which the next plain move ends.

import { eventAt } from '@gakufu/core'
import {
  holdsSelecting,
  NORMAL,
  pickedNote,
  selected,
  selectedSpan,
  single,
  withSelection,
  type Editor,
  type Mode,
} from './editor.ts'
import { measuresDetail } from './measures.ts'
import { toNormal } from './modes.ts'
import { countInWords } from './selection.ts'

// Whether the status line says the editor is selecting: selecting is held
// on, or more than one note, rest, or measure is selected, in the two modes
// where a change is made to everything selected.
export function isSelecting(editor: Editor): boolean {
  const { mode, selection } = editor
  if (holdsSelecting(editor)) return true
  if (!selection) return false
  if (mode.name === 'measures') {
    return selection.anchor.measure !== selection.head.measure
  }
  return mode.name === 'normal' && selected(editor).length > 1
}

// The mode with selecting no longer held on.
function released(mode: Mode): Mode {
  if (mode.name === 'normal') return NORMAL
  return mode.name === 'measures'
    ? { name: 'measures', staves: mode.staves }
    : mode
}

// Ends selecting, however it was reached, and leaves selected the note or
// the measure its far end was on.
export function endSelecting(editor: Editor): Editor {
  return {
    ...editor,
    mode: released(editor.mode),
    selection: single(editor.selection?.head),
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
    selection: selection && { anchor: selection.anchor, head: selection.head },
  }
}

// Goes to Normal, as its button does, and from Normal itself to one selected
// note with selecting ended.
export function backToNormal(editor: Editor): Editor {
  return editor.mode.name === 'normal' ? endSelecting(editor) : toNormal(editor)
}

// Goes back one step: from one note of a chord to the whole chord, or else
// out of selecting, or else from a mode to Normal.
export function stepBack(editor: Editor): Editor {
  const picked = pickedNote(editor)
  if (picked) return { ...editor, selection: single(picked.at) }
  return isSelecting(editor) ? endSelecting(editor) : toNormal(editor)
}

const CHANGES_NOTES = 'A length, a hold, a step up or down, Copy, or Delete'

// What the status line says while selecting: how much is selected, what is
// done to all of it, and how selecting grows and ends, for the keys or for a
// finger.
export function selectingInWords(
  editor: Editor,
  by: 'keys' | 'touch',
): { count: string; does: string; ends: string } | undefined {
  if (!isSelecting(editor)) return undefined
  const ends = holdsSelecting(editor) ? HELD_ENDS[by] : ENDS[by]
  const does = (changes: string) => `${changes} applies to all of them.`
  if (editor.mode.name === 'measures') {
    const { first, last } = selectedSpan(editor)
    const measures = first === last ? 'measure' : 'measures'
    return {
      count: `${measures} ${measuresDetail(editor)}`,
      does: does(CHANGES_NOTES),
      ends,
    }
  }
  const events = selected(editor).map((ref) => eventAt(editor.score, ref))
  const hasNotes = events.some(({ notes }) => notes.length > 0)
  return {
    count: countInWords(events),
    does: does(hasNotes ? CHANGES_NOTES : 'Copy or Delete'),
    ends,
  }
}

const HELD_ENDS = {
  keys: 'H or L takes more, and Escape ends selecting.',
  touch: 'A tap on a note takes all up to it. “Select” ends selecting.',
}

const ENDS = {
  keys: 'A plain move or Escape ends selecting.',
  touch: 'A tap on one note ends selecting.',
}
