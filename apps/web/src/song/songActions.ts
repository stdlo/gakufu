// What is done with a song as it is, wherever it is from: one list, which its
// row in the library, its own sheet, and Find all read.

import type { IconName } from '../icons.tsx'

export type SongAction = {
  does: 'shareLink' | 'saveCopy' | 'makeScore' | 'saveChordPro' | 'print'
  // What it is called in Find, and where its heading says the rest.
  title: string
  label: string
  picture: IconName
  // Its keys, and what Find finds it by besides.
  keys: string[]
  words: string
}

export const SHARE: SongAction = {
  does: 'shareLink',
  title: 'Share',
  label: 'Share',
  picture: 'share',
  keys: [],
  words: 'send give a link',
}

// The files a song is made into.
export const SONG_COPIES: SongAction[] = [
  {
    does: 'saveCopy',
    title: 'Save a copy as a Gakufu file',
    label: 'Gakufu file',
    picture: 'import',
    keys: [],
    words: 'backup download',
  },
  {
    does: 'saveChordPro',
    title: 'Save a copy as ChordPro',
    label: 'ChordPro',
    picture: 'song',
    keys: [],
    words: 'export file cho chopro',
  },
  {
    does: 'print',
    title: 'Save a copy as PDF, or print',
    label: 'PDF, or print',
    picture: 'sheet',
    keys: ['Ctrl+p'],
    words: 'export paper',
  },
]

// What makes a score of the song, which stays as it is.
export const MAKE_SCORE: SongAction = {
  does: 'makeScore',
  title: 'Turn into sheet music',
  label: 'Sheet music',
  picture: 'sheet',
  keys: [],
  words: 'make score staff notes lead melody convert',
}
