// What a finger holds as it rests on the music.

import { headAt, pick, pickToWriteOver } from '../chordNotes.ts'
import {
  holdsSelecting,
  NORMAL,
  sameEvent,
  selected,
  type EditingMode,
  type Editor,
} from '../editor.ts'
import { setEditing, touch } from '../modes.ts'
import { linesOf } from '../overlay.ts'
import { select, selectMeasure } from '../selection.ts'
import { getEditor, update } from '../store.ts'
import {
  FINGER_REACH,
  MEASURE_REACH,
  modeOf,
  refAt,
  selectWritten,
  type Point,
  type Under,
} from '../underPointer.ts'
import { kindSelected, modeFor, type Held } from './circles.ts'

// How long, in milliseconds, a finger rests before the circle opens round it.
export const HOLD_MS = 333

// What a finger that rests is on, selected, and the mode that changes it. What
// is selected stays so, a run of notes too, and beside the notes a finger is
// on their measure.
function findUnder(
  under: Under,
  editor: Editor,
  point: Point,
): { selecting: Editor; mode: EditingMode } | undefined {
  const hit = under.hitAt(point)
  const ref = hit && refAt(hit, undefined)
  if (!ref || !under.isOnMusic(point, MEASURE_REACH)) return undefined
  const written = under.writtenAt(point)
  if (written) {
    return { selecting: selectWritten(editor, written), mode: modeOf(written) }
  }
  const { mode } = setEditing(editor, true)
  if (mode.name === 'notes') {
    const head = under.headUnder(point, hit, true)
    return (
      head && {
        selecting: pickToWriteOver(editor, head.ref, head.note),
        mode,
      }
    )
  }
  const isSelected = selected({ ...editor, mode }).some((one) =>
    sameEvent(one, ref),
  )
  if (mode.name === 'measures' && isSelected) {
    return { selecting: editor, mode }
  }
  if (under.awayFrom(ref, point) > FINGER_REACH) {
    const measure = selectMeasure(select(editor, ref))
    return { selecting: measure, mode: { name: 'measures', staves: 'one' } }
  }
  if (isSelected) return { selecting: editor, mode: NORMAL }
  const head = headAt(linesOf(editor, ref), hit.staffLine)
  const isWhole = editor.mode.name === 'view' || head === undefined
  return {
    selecting: isWhole ? select(editor, ref) : pick(editor, ref, head),
    mode: NORMAL,
  }
}

// Selects what a finger has rested on, for the circle to open for it, or finds
// nothing there that has one. While viewing, it is touched as by a tap. A finger
// does nothing so while words are typed, or while selecting is held on, when it
// takes more or fewer notes.
export function takeHold(
  under: Under,
  point: Point,
): Pick<Held, 'kind' | 'verse'> | undefined {
  const editor = getEditor()
  const { name } = editor.mode
  const isTyping = name === 'lyrics' || name === 'chords'
  if (isTyping || holdsSelecting(editor)) return undefined
  const found = findUnder(under, editor, point)
  if (!found) return undefined
  const { selecting, mode } = found
  const held = kindSelected({ ...selecting, mode })
  if (!held) return undefined
  update(() =>
    name === 'view'
      ? touch(selecting, mode)
      : { ...selecting, mode: modeFor(held, selecting) },
  )
  return held
}
