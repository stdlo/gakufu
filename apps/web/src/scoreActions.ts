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
  | { does: 'shareLink' }
  // How it makes a file of a score, open or not.
  | { does: 'save'; save: (score: Score) => void }
  | { does: 'print' }
  | { does: 'changeTo'; instrument: Instrument }
)

// What is done with a score as it is, wherever it is from. A score opened from
// a link is offered these and no others: its id can be that of one of the
// visitor's own, which what changes a score of the library would then change.
export const UNCHANGING_ACTIONS: ScoreAction[] = [
  { label: 'Share a link', command: 'shareLink', does: 'shareLink' },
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

// The actions for a score of the library, in the order the library offers
// them. A score of several parts is changed part by part, with the commands.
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
    ...UNCHANGING_ACTIONS,
  ]
}

// Everything the library offers for one of its scores. Deleting is the
// library's alone, since an open score is not deleted from under its editor.
export function libraryActions(
  score: Score,
): (ScoreAction | { label: string; does: 'delete' })[] {
  return [...scoreActions(score), { label: 'Delete', does: 'delete' }]
}
