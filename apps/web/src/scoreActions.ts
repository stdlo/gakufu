// What is done with a whole score: one list, which its row in the library
// and its own menu while it is open both read, so the two never offer
// different things.

import type { Instrument, Score } from '@gakufu/core'
import { saveCopy, saveMidi, saveMusicXml } from './download.ts'
import { INSTRUMENTS } from './instrument.ts'

export type ScoreAction = {
  label: string
  // The command that does it to the open score.
  command: string
} & (
  | // How it makes a file of a score, open or not.
    { does: 'save'; save: (score: Score) => void }
  | { does: 'print' }
  | { does: 'changeTo'; instrument: Instrument }
)

const SAVING: ScoreAction[] = [
  { label: 'Save a copy', command: 'saveCopy', does: 'save', save: saveCopy },
  {
    label: 'Export MusicXML',
    command: 'exportMusicXml',
    does: 'save',
    save: saveMusicXml,
  },
  {
    label: 'Export MIDI',
    command: 'exportMidi',
    does: 'save',
    save: saveMidi,
  },
  { label: 'Export PDF', command: 'print', does: 'print' },
]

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
      label: `Change to ${instrument}`,
      command: `instrument-${instrument}`,
      does: 'changeTo',
      instrument,
    })),
    ...SAVING,
  ]
}
