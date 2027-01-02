// What is done with a whole score: one list, which its row in the library
// and its own menu while it is open both read, so the two never offer
// different things.

import type { Instrument, Score } from '@gakufu/core'
import { saveCopy, saveMidi, saveMusicXml } from './download.ts'
import type { IconName } from './icons.tsx'
import { INSTRUMENTS } from './instrument.ts'

export type ScoreAction = {
  label: string
  // What stands before it in a menu.
  picture: IconName
  // The command that does it to the open score.
  command: string
  // The kind of file it exports to another program, if it does.
  format?: string
} & (
  | { does: 'shareLink' }
  // How it makes a file of a score, open or not.
  | { does: 'save'; save: (score: Score) => void | Promise<void> }
  | { does: 'print' }
  | { does: 'changeTo'; instrument: Instrument }
  | { does: 'takePart' }
  | { does: 'duplicate' }
  | { does: 'makeSong' }
)

// What is done with a score as it is, wherever it is from. A score opened from
// a link is offered these and no others: its id can be that of one of the
// visitor's own, which what changes a score of the library would then change.
export const SHARE_LINK: ScoreAction = {
  label: 'Share a link',
  picture: 'share',
  command: 'shareLink',
  does: 'shareLink',
}
// The files a score is made into.
export const EXPORTS: ScoreAction[] = [
  {
    label: 'Save a copy',
    picture: 'import',
    command: 'saveCopy',
    does: 'save',
    save: saveCopy,
  },
  {
    label: 'Export MusicXML',
    picture: 'sheet',
    command: 'exportMusicXml',
    format: 'MusicXML',
    does: 'save',
    save: saveMusicXml,
  },
  {
    label: 'Export MIDI',
    picture: 'midi',
    command: 'exportMidi',
    format: 'MIDI',
    does: 'save',
    save: saveMidi,
  },
  {
    label: 'Export PDF',
    picture: 'sheet',
    command: 'print',
    format: 'PDF',
    does: 'print',
  },
]
// What makes a part that is for one instrument one for each of the others.
export function instrumentActions(now: Instrument): ScoreAction[] {
  return INSTRUMENTS.filter((instrument) => instrument !== now).map(
    (instrument) => ({
      label: `Change to ${instrument}`,
      picture: instrument,
      command: `instrument-${instrument}`,
      does: 'changeTo',
      instrument,
    }),
  )
}

// What makes something else of a score, which stays as it is.
export const PART_AS_SCORE: ScoreAction = {
  label: 'Part as a new score',
  picture: 'sheet',
  command: 'partAsScore',
  does: 'takePart',
}
export const MAKE_SONG: ScoreAction = {
  label: 'Make a song',
  picture: 'song',
  command: 'makeSong',
  does: 'makeSong',
}
export const DUPLICATE: ScoreAction = {
  label: 'Duplicate',
  picture: 'copy',
  command: 'duplicate',
  does: 'duplicate',
}

// What the library alone does with one of its scores. Selecting is of its
// rows, a list is one of its own, and deleting is the library's alone, since an
// open score is not deleted from under its editor.
type LibraryOnly = {
  label: string
  picture: IconName
  does: 'addToList' | 'select' | 'delete'
}

// Everything the library offers for one of its scores, in the order of use,
// from the instrument of each of its parts: the library lists a score without
// reading it. A score of several parts is changed part by part, in its own
// menu. The files it is made into are one line, and so is what is made of it.
export function libraryActions(
  instruments: Instrument[],
): (
  | ScoreAction
  | LibraryOnly
  | { label: string; picture: IconName; holds: ScoreAction[] }
)[] {
  const [only, ...others] = instruments
  return [
    SHARE_LINK,
    { label: 'Export…', picture: 'import', holds: EXPORTS },
    DUPLICATE,
    {
      label: 'Turn into…',
      picture: 'turnInto',
      holds: [
        ...(only && others.length === 0 ? instrumentActions(only) : []),
        PART_AS_SCORE,
        MAKE_SONG,
      ],
    },
    { label: 'Add to a list…', picture: 'list', does: 'addToList' },
    { label: 'Select', picture: 'select', does: 'select' },
    { label: 'Delete', picture: 'erase', does: 'delete' },
  ]
}
