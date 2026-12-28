// Tidying the voices of a score, as an import does those it reads, for one
// that was imported before.

import {
  cursorAt,
  eventAtCursor,
  measureNumbers,
  tidyVoices,
  type EventRef,
  type MeasureRef,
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

// Takes the voices of nothing but rests off the chosen measures, and says
// which it changed and which it left.
export function tidy(editor: Editor): Editor {
  const { score, tidied, left } = tidyVoices(editor.score, chosen(editor))
  const numbers = measureNumbers(score.measures)
  const listed = (refs: MeasureRef[]) => {
    const measures = new Set(refs.map(({ measure }) => measure))
    return measureList(
      [...measures].toSorted((a, b) => a - b),
      numbers,
    )
  }
  const isTidied = (at: MeasureRef) =>
    tidied.some(
      ({ part, staff, measure }) =>
        part === at.part && staff === at.staff && measure === at.measure,
    )
  // The event at the time of one that may have been in a voice that is gone.
  const moved = (ref: EventRef): EventRef => {
    if (!isTidied(ref)) return ref
    const cursor = { ...cursorAt(editor.score, ref), voice: 0 }
    return eventAtCursor(score, cursor) ?? { ...ref, voice: 0, event: 0 }
  }
  const { selection } = editor
  const head = selection && moved(selection.head)
  const anchor = selection && moved(selection.anchor)
  const said: string[] = []
  if (tidied.length > 0) said.push(`One voice now in ${listed(tidied)}.`)
  if (left.length > 0) {
    const count = new Set(left.map(({ measure }) => measure)).size
    const were =
      count === 1
        ? '1 measure left as it was'
        : `${count} measures left as they were`
    said.push(
      `${were}: ${listed(left)}, where a slur or another mark would be lost.`,
    )
  }
  if (tidied.length === 0) {
    return refuse(editor, said[0] ?? 'No voice of only rests to take off.')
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
    notice: said.join(' '),
  }
}
