// What is done with a whole score: one list, which its row in the library
// and its own menu while it is open both read, so the two never offer
// different things.

import type { Instrument, Score } from '@gakufu/core'
import { INSTRUMENTS } from './instrument.ts'

export type ScoreAction =
  | {
      does: 'saveCopy' | 'exportMusicXml' | 'exportMidi' | 'exportPdf'
      label: string
    }
  | { does: 'changeTo'; instrument: Instrument; label: string }

// The actions for a score, in the order the library offers them. A score
// of several parts is changed part by part, with the commands. Deleting is
// not among them: the library alone offers it, after these, since an open
// score is not deleted from under its editor.
export function scoreActions(score: Score): ScoreAction[] {
  const [only, ...others] = score.parts
  const instruments =
    only && others.length === 0
      ? INSTRUMENTS.filter((instrument) => instrument !== only.instrument)
      : []
  return [
    ...instruments.map((instrument): ScoreAction => ({
      does: 'changeTo',
      instrument,
      label: `Change to ${instrument}`,
    })),
    { does: 'saveCopy', label: 'Save a copy' },
    { does: 'exportMusicXml', label: 'Export MusicXML' },
    { does: 'exportMidi', label: 'Export MIDI' },
    { does: 'exportPdf', label: 'Export PDF' },
  ]
}
