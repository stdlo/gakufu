// The middle of a circle: the name of what is chosen, and what a tap there takes
// in its place. From a note that is its measure, then the measure for both hands,
// and then the note again. What is selected stays so all the while, and only how
// much of its measure is taken changes.

import { eventAt, measureNumbers, partAt } from '@gakufu/core'
import {
  NORMAL,
  pickedNote,
  selected,
  selectedSpan,
  type Editor,
} from '../editor.ts'
import { pitchName } from '../entry.ts'
import { touch } from '../modes.ts'
import { kindSelected, modeFor, type Chosen, type HeldKind } from './circles.ts'

const NOTE: Chosen = { kind: 'note', verse: 1 }
export const MEASURE: Chosen = { kind: 'measure', verse: 1 }

const TAKEN: Partial<Record<HeldKind, string>> = {
  note: 'note',
  rest: 'rest',
  several: 'notes',
}

// A note by its letter, several by how many they are, and measures by their
// numbers.
function nameOfChosen(editor: Editor, kind: HeldKind): string {
  const { score, selection } = editor
  if (!selection) return ''
  if (kind === 'measure') {
    const numbers = measureNumbers(score.measures)
    const { first, last } = selectedSpan(editor)
    return first === last
      ? `Measure ${numbers[first]}`
      : `${numbers[first]}–${numbers[last]}`
  }
  if (kind === 'several') {
    return `${selected({ ...editor, mode: NORMAL }).length} notes`
  }
  if (kind === 'rest') return 'Rest'
  const { notes } = eventAt(score, selection.head)
  const only =
    pickedNote(editor)?.note ?? (notes.length === 1 ? notes[0] : undefined)
  return only ? pitchName(only).replace(/\d+$/, '') : 'Chord'
}

// What is chosen, as ‘F♯’, ‘3 notes’, or ‘Measure 2’, and what a tap takes, with
// the word for it.
export function takingOf(
  editor: Editor,
  { kind, isOnEveryStaff }: Chosen,
): { name: string; next: string; takes: Chosen } {
  const { score, selection } = editor
  const name = nameOfChosen(editor, kind)
  if (kind !== 'measure') return { name, next: 'measure', takes: MEASURE }
  const staves = partAt(score, selection?.head.part ?? 0).staves.length
  if (staves > 1 && !isOnEveryStaff) {
    const takes = { ...MEASURE, isOnEveryStaff: true }
    return { name, next: 'both hands', takes }
  }
  const takes = kindSelected({ ...editor, mode: NORMAL }) ?? NOTE
  return {
    name: staves > 1 ? 'Both hands' : name,
    next: TAKEN[takes.kind] ?? 'note',
    takes,
  }
}

// Takes something else of what is selected, which the page then marks. While
// viewing it is touched, as by a tap, and while notes are written that goes on.
export function take(editor: Editor, chosen: Chosen): Editor {
  const mode = modeFor(chosen, editor)
  if (editor.mode.name === 'view') return touch(editor, mode)
  return editor.mode.name === 'notes'
    ? editor
    : { ...editor, mode, notice: undefined, offer: undefined }
}
