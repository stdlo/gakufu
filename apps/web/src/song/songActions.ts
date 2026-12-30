// What is done with a song as it is, wherever it is from: one list, which its
// row in the library, its own menu, and the command list all read.

export type SongAction = {
  does: 'shareLink' | 'saveCopy' | 'saveChordPro' | 'print'
  label: string
  // The kind of file it exports to another program, if it does.
  format?: string
  // Its keys, and what the command list finds it by besides.
  keys: string[]
  words: string
}

export const SONG_ACTIONS: SongAction[] = [
  { does: 'shareLink', label: 'Share a link', keys: [], words: 'send give' },
  {
    does: 'saveCopy',
    label: 'Save a copy',
    keys: ['Ctrl+s'],
    words: 'file backup download',
  },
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
