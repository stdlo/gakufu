// Choosing where a finger pastes what it has copied. A tap is the place, and
// nothing else, until that is pasted or let go.

import type { EventRef } from '@gakufu/core'
import type { Editor } from './editor.ts'
import { touch } from './modes.ts'
import { select, selectMeasure } from './selection.ts'

// Selects the note, or for whole measures the measure, that a tap is on. While
// notes are written the cursor is the place, and the tap has moved it.
export function choosePlace(editor: Editor, at: EventRef): Editor {
  const { carried, mode } = editor
  if (!carried) return editor
  const placed = { ...editor, carried: { ...carried, isPlaced: true } }
  if (mode.name === 'notes') return placed
  const chosen = select(placed, at)
  if (mode.name !== 'view') return { ...chosen, mode: carried.mode }
  const isMeasure = carried.mode.name === 'measures'
  return touch(isMeasure ? selectMeasure(chosen) : chosen, carried.mode)
}

export function letGoOfCopied(editor: Editor): Editor {
  return { ...editor, carried: undefined }
}
