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
import {
  hasCircle,
  kindOfPage,
  kindSelected,
  modeFor,
  type Chosen,
  type Held,
} from './circles.ts'
import { outOf } from './usualPlace.ts'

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

// Whether a finger that rests there would have a circle open round it, which it
// is shown from the moment it comes down.
export function canHold(under: Under, point: Point): boolean {
  const editor = getEditor()
  const { name } = editor.mode
  if (name === 'lyrics' || name === 'chords' || holdsSelecting(editor)) {
    return false
  }
  const found = findUnder(under, editor, point)
  const held = found && kindSelected({ ...found.selecting, mode: found.mode })
  return held !== undefined && hasCircle(held.kind)
}

// The note or rest a tap is on, whose circle opens at its usual place: what is
// selected once the tap has selected, where the finger was no further from it
// than one that holds it may be. A measure has its circle at a second tap.
export function tapped(
  under: Under,
  point: Point,
  isTwice: boolean,
): Chosen | undefined {
  const editor = getEditor()
  const { name } = editor.mode
  if (name !== 'normal' && name !== 'measures') return undefined
  const held = kindSelected(editor)
  if (held?.kind === 'measure') return isTwice ? held : undefined
  const hit = under.hitAt(point)
  const ref = hit && refAt(hit, undefined)
  const isOnIt =
    ref !== undefined &&
    editor.selection !== undefined &&
    sameEvent(ref, editor.selection.head) &&
    under.awayFrom(ref, point) <= FINGER_REACH
  const isNote = held?.kind === 'note' || held?.kind === 'rest'
  return isOnIt && isNote ? held : undefined
}

// Selects what a finger has rested on, for the circle to open for it, or finds
// nothing there that has one. While viewing, it is touched as by a tap. A finger
// does nothing so while words are typed, or while selecting is held on, when it
// takes more or fewer notes. While notes are written that stays on, so that no
// key of the piano goes from under a finger.
export function takeHold(
  under: Under,
  point: Point,
): (Chosen & Pick<Held, 'writing'>) | undefined {
  const editor = getEditor()
  const { name } = editor.mode
  const isTyping = name === 'lyrics' || name === 'chords'
  if (isTyping || holdsSelecting(editor)) return undefined
  const found = findUnder(under, editor, point)
  if (!found) return undefined
  const { selecting, mode } = found
  const held = kindSelected({ ...selecting, mode })
  if (!held) return undefined
  if (name === 'view') {
    update(() => touch(selecting, mode))
    return held
  }
  if (name === 'notes') {
    update(() => selecting)
    return { ...held, writing: editor }
  }
  update(() => ({ ...selecting, mode: modeFor(held, selecting) }))
  return held
}

// Selects what a right click is on, as a finger that rests there does, for its
// menu. While selecting is held on, that is what is selected already, and beside
// the music it is the page.
export function takeAtPointer(
  under: Under,
  point: Point,
): Chosen & Pick<Held, 'writing'> {
  const editor = getEditor()
  const held = holdsSelecting(editor)
    ? kindSelected(editor)
    : takeHold(under, point)
  return held ?? kindOfPage()
}

// The circle at its usual place for what is selected, as the button of the bar
// opens it, which it comes out of. What is typed at a note has none.
export function heldAtUsualPlace(button: Element): Held | undefined {
  const chosen = kindSelected(getEditor())
  if (!chosen || !hasCircle(chosen.kind)) return undefined
  return { ...chosen, ...outOf(button) }
}
