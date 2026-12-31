// The same chord played another way: turned to another inversion, or held in
// another shape. Its place, its length, and its marks stay.

import {
  eventAt,
  partAt,
  revoiceEvents,
  tiedChain,
  type EventRef,
  type Note,
} from '@gakufu/core'
import { lowToHigh, turnChord } from '@gakufu/theory'
import { distinct } from './changes.ts'
import { pastRange } from './chordNotes.ts'
import { commit, hasEvent, refuse, selected, type Editor } from './editor.ts'

// Has chords played as other notes, on all the pieces of one cut by a barline.
function revoice(
  editor: Editor,
  chords: EventRef[],
  voiced: (notes: Note[]) => Note[],
): Editor {
  const [first] = chords
  if (!first) return editor
  const refs = distinct(chords.flatMap((ref) => tiedChain(editor.score, ref)))
  const score = revoiceEvents(editor.score, refs, voiced)
  const notes = refs.flatMap((ref) => eventAt(score, ref).notes)
  const past = pastRange(partAt(score, first.part), notes)
  if (past) return refuse(editor, past)
  const lastPitch = eventAt(score, first).notes.at(-1)
  return commit(editor, score, { lastPitch })
}

// Puts another way to play a chord in its place.
export function replaceChord(
  editor: Editor,
  at: EventRef,
  notes: Note[],
): Editor {
  if (!hasEvent(editor.score, at)) return editor
  return revoice(editor, [at], () => notes)
}

function chordsSelected(editor: Editor): EventRef[] {
  return selected(editor).filter(
    (ref) => eventAt(editor.score, ref).notes.length > 1,
  )
}

// Why turning a chord does nothing: none is selected.
export function invertNeeds(editor: Editor): string | undefined {
  return chordsSelected(editor).length > 0
    ? undefined
    : 'Select a chord to invert it.'
}

// Turns the selected chords to their next inversion, or to their last one.
export function invertSelected(editor: Editor, by: 1 | -1): Editor {
  const needs = invertNeeds(editor)
  if (needs) return refuse(editor, needs)
  return revoice(editor, chordsSelected(editor), (notes) =>
    turnChord(
      lowToHigh(notes).map(({ step, alter, octave }) => ({
        step,
        alter,
        octave,
      })),
      by,
    ),
  )
}
