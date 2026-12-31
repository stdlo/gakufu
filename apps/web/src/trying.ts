// What the fingering window and the look-up do with a way to play something.

import {
  eventAt,
  partAt,
  soundOf,
  type Instrument,
  type Note,
  type Part,
} from '@gakufu/core'
import { insertNotes } from './entry.ts'
import { audition } from './playback.ts'
import { getEditor, update } from './store.ts'

// Lets it be heard: in the sound of the part, or on another instrument than
// the part's in that one's own.
export function hear(
  notes: Note[],
  instrument: Instrument,
  part: Part | undefined,
): void {
  const sound = part?.instrument === instrument ? soundOf(part) : instrument
  audition(notes, { instrument, sound })
}

// Lets the selected note or chord be heard, unless the change asked of it was
// refused.
export function hearSelected(): void {
  const { score, selection, notice } = getEditor()
  if (!selection || notice) return
  const { head } = selection
  const part = partAt(score, head.part)
  hear(eventAt(score, head).notes, part.instrument, part)
}

export function putIn(notes: Note[], instrument: Instrument): void {
  update((editor) => insertNotes(editor, notes, instrument))
}
