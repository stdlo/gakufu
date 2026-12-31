// Writing notes, while the circle changes one that is written already. The
// choice is made for the note that is held, and writing then goes on where it
// was.

import {
  cursorAt,
  durationTicks,
  eventAt,
  tiedChain,
  type Cursor,
  type EventRef,
  type Score,
} from '@gakufu/core'
import { eventAtTick, single, type Editor } from '../editor.ts'

function isEarlier(one: Cursor, other: Cursor): boolean {
  return one.measure === other.measure
    ? one.tick < other.tick
    : one.measure < other.measure
}

// The writing cursor after a note was given another length: past the note where
// that has come to last over it, so that the next one doesn't take its place.
function pastNote(score: Score, ref: EventRef, cursor: Cursor): Cursor {
  const isInItsVoice = (['part', 'staff', 'voice'] as const).every(
    (field) => ref[field] === cursor[field],
  )
  const pieces = tiedChain(score, ref)
  const last = pieces.at(-1) ?? ref
  const from = cursorAt(score, pieces[0] ?? ref)
  const { tick, ...place } = cursorAt(score, last)
  const end = {
    ...place,
    tick: tick + durationTicks(eventAt(score, last).duration),
  }
  return isInItsVoice && isEarlier(from, cursor) && isEarlier(cursor, end)
    ? end
    : cursor
}

// Goes on writing as it was in `writing`, after something was done to the note
// that is selected or nothing was. An undo of that goes back there too.
export function goOnWriting(editor: Editor, writing: Editor): Editor {
  const { score, mode, cursor, selection, duration, lastPitch } = writing
  const goingOn = { ...editor, mode, cursor, selection, duration, lastPitch }
  if (editor.score === score) return goingOn
  const changed = editor.selection?.head
  const last =
    selection && eventAtTick(editor.score, cursorAt(score, selection.head))
  return {
    ...goingOn,
    cursor: changed ? pastNote(editor.score, changed, cursor) : cursor,
    selection: single(last),
    past: editor.past.map((step) =>
      step.score === score ? { score, selection, cursor } : step,
    ),
  }
}
