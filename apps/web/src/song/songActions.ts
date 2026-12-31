// What is done with a song as it is, wherever it is from: one list, which its
// row in the library, its own menu, and the command list all read.

export type SongAction = {
  does: 'shareLink' | 'saveCopy' | 'makeScore' | 'saveChordPro' | 'print'
  label: string
  // The kind of file it exports to another program, if it does.
  format?: string
  // Its keys, and what the command list finds it by besides.
  keys: string[]
  words: string
}

// What makes a score of the song, which stays as it is.
export const MAKE_SCORE: SongAction = {
  does: 'makeScore',
  label: 'Make sheet music',
  keys: [],
  words: 'score staff notes lead melody convert',
}

export const SONG_ACTIONS: SongAction[] = [
  { does: 'shareLink', label: 'Share a link', keys: [], words: 'send give' },
  {
    does: 'saveCopy',
    label: 'Save a copy',
    keys: ['Ctrl+s'],
    words: 'file backup download',
  },
  MAKE_SCORE,
  {
    does: 'saveChordPro',
    label: 'Export ChordPro',
    format: 'ChordPro',
    keys: [],
    words: 'file save cho chopro',
  },
  {
    does: 'print',
    label: 'Export PDF',
    format: 'PDF',
    keys: ['Ctrl+p'],
    words: 'print paper save',
  },
]
