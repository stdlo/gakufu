// Tidying the voices of a score, as an import does those it reads: for one
// that was imported before, or whose voices were typed so.

import {
  cursorAt,
  eventAtCursor,
  measureNumbers,
  tidyVoices,
  type EventRef,
  type MeasureRef,
  type Score,
} from '@gakufu/core'
import {
  commit,
  refuse,
  selected,
  selectedMeasures,
  single,
  type Editor,
} from './editor.ts'
import { measureList } from './measures.ts'

// The measures to tidy: those the selection touches when it covers more than
// one event or is of whole measures, and otherwise the whole score.
function chosen(editor: Editor): MeasureRef[] {
  const { score, mode } = editor
  if (mode.name === 'measures') return selectedMeasures(editor)
  const refs = selected(editor)
  if (refs.length > 1) {
    const measures = [...Map.groupBy(refs, ({ measure }) => measure).values()]
    return measures.flatMap(([ref]) => ref ?? [])
  }
  return score.parts.flatMap(({ staves }, part) =>
    staves.flatMap((staff, staffIndex) =>
      staff.measures.map((_, measure) => ({
        part,
        staff: staffIndex,
        measure,
      })),
    ),
  )
}

// The event at the time of one of a measure that has one voice now.
function inOneVoice(before: Score, after: Score, ref: EventRef): EventRef {
  const cursor = { ...cursorAt(before, ref), voice: 0 }
  return eventAtCursor(after, cursor) ?? { ...ref, voice: 0, event: 0 }
}

// Gives the chosen measures one voice where their two never sound at once,
// and puts the upper voice first where they do. Says which measures it
// changed.
export function tidy(editor: Editor): Editor {
  const { score, joined, changedRound } = tidyVoices(
    editor.score,
    chosen(editor),
  )
  if (score === editor.score) return refuse(editor, 'No voices here to tidy.')
  const isIn = (refs: MeasureRef[], at: MeasureRef) =>
    refs.some(
      ({ part, staff, measure }) =>
        part === at.part && staff === at.staff && measure === at.measure,
    )
  const moved = (ref: EventRef) => {
    if (isIn(joined, ref)) return inOneVoice(editor.score, score, ref)
    return isIn(changedRound, ref) ? { ...ref, voice: 1 - ref.voice } : ref
  }
  const head = editor.selection && moved(editor.selection.head)
  const anchor = editor.selection && moved(editor.selection.anchor)
  const numbers = measureNumbers(score.measures)
  const said = (what: string, refs: MeasureRef[]) => {
    const changed = [...new Set(refs.map(({ measure }) => measure))]
    if (changed.length === 0) return []
    const list = measureList(
      changed.toSorted((a, b) => a - b),
      numbers,
    )
    return [`${what} in ${list}.`]
  }
  return {
    ...commit(editor, score, {
      // A selection is in one voice, so of one that no longer is, its head
      // is left.
      selection:
        head && anchor && head.voice === anchor.voice
          ? { anchor, head }
          : single(head),
      cursor: head ? cursorAt(score, head) : { ...editor.cursor, voice: 0 },
    }),
    notice: [
      ...said('One voice now', joined),
      ...said('The upper voice is now the first', changedRound),
    ].join(' '),
  }
}
