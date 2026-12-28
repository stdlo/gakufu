// Measures mode: whole measures are selected, on one staff or on every
// staff of the part, and its keys put the signs that belong to measures
// around them.

import {
  measureNumbers,
  partAt,
  setMeasureMeta,
  type Score,
} from '@gakufu/core'
import {
  apply,
  here,
  refuse,
  select,
  selectedMeasures,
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

// The first and the last of the selected measures.
function span(editor: Editor): { first: number; last: number } | undefined {
  const measures = selectedMeasures(editor).map(({ measure }) => measure)
  return measures.length > 0
    ? { first: Math.min(...measures), last: Math.max(...measures) }
    : undefined
}

// Puts repeat signs around the selected measures, or takes them off when
// both are there.
export function repeatMeasures(editor: Editor): Editor {
  const selected = span(editor)
  if (!selected) return editor
  const { first, last } = selected
  const { measures } = editor.score
  const has = measures[first]?.repeatStart && measures[last]?.repeatEnd
  return apply(editor, (score) =>
    setMeasureMeta(setMeasureMeta(score, first, { repeatStart: !has }), last, {
      repeatEnd: !has,
    }),
  )
}

function setEndings(
  score: Score,
  from: number,
  to: number,
  ending: number[] | undefined,
): Score {
  let changed = score
  for (let measure = from; measure <= to; measure += 1) {
    changed = setMeasureMeta(changed, measure, { ending })
  }
  return changed
}

// Whether every one of these measures is under this ending.
function haveEnding(editor: Editor, from: number, to: number, pass: number) {
  return editor.score.measures
    .slice(from, to + 1)
    .every(({ ending }) => ending?.join() === String(pass))
}

// Makes the selected measures a first ending: the repeat sign after them
// and a second ending on the measure that follows come with it, since a
// first ending is never written without them. Pressed again on the same
// measures, it takes all three off.
export function firstEnding(editor: Editor): Editor {
  const selected = span(editor)
  if (!selected) return editor
  const { first, last } = selected
  const has = haveEnding(editor, first, last, 1)
  const hasNext = last + 1 < editor.score.measures.length
  return apply(editor, (score) => {
    const ended = setMeasureMeta(
      setEndings(score, first, last, has ? undefined : [1]),
      last,
      { repeatEnd: !has },
    )
    if (!hasNext) return ended
    // Taking the first ending off leaves a second one that was made
    // apart from it.
    if (has && !haveEnding(editor, last + 1, last + 1, 2)) return ended
    return setEndings(ended, last + 1, last + 1, has ? undefined : [2])
  })
}

// Makes the selected measures a second ending, or takes it off them.
export function secondEnding(editor: Editor): Editor {
  const selected = span(editor)
  if (!selected) return editor
  const { first, last } = selected
  const has = haveEnding(editor, first, last, 2)
  return apply(editor, (score) =>
    setEndings(score, first, last, has ? undefined : [2]),
  )
}

// What the status line says of the mode: the selected measures by their
// numbers, as '4 of 8' or '4 to 6 of 8', and whether on both staves.
export function measuresDetail(editor: Editor): string {
  const numbers = measureNumbers(editor.score.measures)
  const selected = selectedMeasures(editor).map(({ measure }) => measure)
  const name = (measure: number) =>
    numbers[measure] === 0 ? 'the pickup' : String(numbers[measure])
  const first = name(Math.min(...selected))
  const last = name(Math.max(...selected))
  const span = first === last ? first : `${first} to ${last}`
  const staves = new Set(selectedMeasures(editor).map(({ staff }) => staff))
  return (
    `${span} of ${numbers.at(-1)}` + (staves.size > 1 ? ' · both staves' : '')
  )
}
