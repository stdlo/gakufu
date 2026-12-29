// What is done with a whole score: one list, for its row in the library and
// for any menu of an open score.

import type { Instrument, Score } from '@gakufu/core'
import { INSTRUMENTS } from './instrument.ts'

// What is done with a score as it is, wherever it is from. A score opened from
// a link is offered these and no others.
export type ScoreAction = {
  does: 'shareLink' | 'saveCopy' | 'exportMusicXml' | 'exportMidi' | 'exportPdf'
  label: string
}

export const SCORE_ACTIONS: ScoreAction[] = [
  { does: 'shareLink', label: 'Share a link' },
  { does: 'saveCopy', label: 'Save a copy' },
  { does: 'exportMusicXml', label: 'Export MusicXML' },
  { does: 'exportMidi', label: 'Export MIDI' },
  { does: 'exportPdf', label: 'Export PDF' },
]

// What changes the score that the library has under an id. The id of a score
// from a link can be that of one of the visitor's own, so these are never for
// a score that is not from the library.
export type StoredAction =
  | { does: 'changeTo'; instrument: Instrument; label: string }
  | { does: 'delete'; label: string }

// A score of several parts is changed part by part, in the editor.
export function changesOf(score: Score): StoredAction[] {
  const [only, ...others] = score.parts
  if (!only || others.length > 0) return []
  return INSTRUMENTS.filter((name) => name !== only.instrument).map(
    (instrument) => ({
      does: 'changeTo',
      instrument,
      label: `Change to ${instrument}`,
    }),
  )
}

// Everything the library offers for one of its scores, in its order.
export function libraryActions(score: Score): (ScoreAction | StoredAction)[] {
  return [
    ...changesOf(score),
    ...SCORE_ACTIONS,
    { does: 'delete', label: 'Delete' },
  ]
}
