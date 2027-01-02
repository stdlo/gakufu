// What a whole score is made into, in one list each, which its row in the library
// and its own sheet while it is open both read, so the two never offer different
// things.

import type { Instrument, Score } from '@gakufu/core'
import { saveCopy, saveMidi, saveMusicXml } from './download.ts'
import type { IconName } from './icons.tsx'
import { INSTRUMENTS } from './instrument.ts'

export type ScoreAction = {
  label: string
  // What stands before it.
  picture: IconName
  // The command that does it to the open score.
  command: string
} & (
  | // How it makes a file of a score, open or not.
    { does: 'save'; save: (score: Score) => void | Promise<void> }
  | { does: 'print' }
  | { does: 'changeTo'; instrument: Instrument }
  | { does: 'takePart' }
  | { does: 'makeSong' }
)

// The files a score is made into.
export const SCORE_COPIES: ScoreAction[] = [
  {
    label: 'Gakufu file',
    picture: 'import',
    command: 'saveCopy',
    does: 'save',
    save: saveCopy,
  },
  {
    label: 'MusicXML',
    picture: 'sheet',
    command: 'exportMusicXml',
    does: 'save',
    save: saveMusicXml,
  },
  {
    label: 'MIDI',
    picture: 'midi',
    command: 'exportMidi',
    does: 'save',
    save: saveMidi,
  },
  {
    label: 'PDF, or print',
    picture: 'sheet',
    command: 'print',
    does: 'print',
  },
]

// What makes something else of a score, which stays as it is.
export const MADE_OF_SCORE: ScoreAction[] = [
  {
    label: 'A one-part score',
    picture: 'sheet',
    command: 'partAsScore',
    does: 'takePart',
  },
  {
    label: 'A song',
    picture: 'song',
    command: 'makeSong',
    does: 'makeSong',
  },
]

// What a score of one part is made into, from the library, which lists it with
// the instrument of each of its parts and without reading it: one for each of the
// other instruments too. One of several parts is changed part by part, once it is
// open.
export function turnsOfScore(instruments: Instrument[]): ScoreAction[] {
  const [only, ...others] = instruments
  const changes =
    only && others.length === 0
      ? INSTRUMENTS.filter((instrument) => instrument !== only)
      : []
  return [
    ...changes.map((instrument): ScoreAction => ({
      label: `A ${instrument} score`,
      picture: instrument,
      command: `instrument-${instrument}`,
      does: 'changeTo',
      instrument,
    })),
    ...MADE_OF_SCORE,
  ]
}
