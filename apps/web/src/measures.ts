// Measures mode: whole measures are selected, on one staff or on every
// staff of the part. The signs its keys put on them are in `endings.ts`.

import { measureNumbers, partAt } from '@gakufu/core'
import {
  here,
  refuse,
  select,
  selectedMeasures,
  selectedSpan,
  type Editor,
} from './editor.ts'

// Enters the mode with the measure the selection is in selected on its
// staff.
export function enterMeasures(editor: Editor): Editor {
  const head = here(editor)
  if (!head) return editor
  return { ...select(editor, head), mode: { name: 'measures', staves: 'one' } }
}

// Takes the selected measures on every staff of the part, and on one staff
// again when they are.
export function toggleStaves(editor: Editor): Editor {
  const { mode, selection, score } = editor
  if (mode.name !== 'measures' || !selection) return editor
  if (partAt(score, selection.head.part).staves.length === 1) {
    return refuse(editor, 'This part has one staff.')
  }
  const staves = mode.staves === 'one' ? 'part' : 'one'
  return { ...editor, mode: { name: 'measures', staves } }
}

// What the status line says of the mode: the selected measures by their
// numbers, as '4 of 8' or '4 to 6 of 8', and whether on both staves.
export function measuresDetail(editor: Editor): string {
  const numbers = measureNumbers(editor.score.measures)
  const name = (measure: number) =>
    numbers[measure] === 0 ? 'the pickup' : String(numbers[measure])
  const selected = selectedSpan(editor)
  const first = name(selected.first)
  const last = name(selected.last)
  const span = first === last ? first : `${first} to ${last}`
  const staves = new Set(selectedMeasures(editor).map(({ staff }) => staff))
  return (
    `${span} of ${numbers.at(-1)}` + (staves.size > 1 ? ' · both staves' : '')
  )
}
