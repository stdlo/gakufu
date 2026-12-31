// The words for the kinds that the table of commands sorts by.

import type { Kind } from './command.ts'

// The kinds in the order Help has them, each with its heading.
export const KIND_WORD: Record<Kind, string> = {
  modes: 'Modes',
  moving: 'Moving and selecting',
  notes: 'Notes',
  lengths: 'Lengths',
  rests: 'Rests and voices',
  chords: 'Chords',
  lyrics: 'Lyrics',
  fingers: 'Fingers',
  marks: 'Marks',
  measures: 'Measures',
  repeats: 'Repeats and jumps',
  signature: 'Key, time, clef, and tempo',
  playing: 'Sound and playback',
  files: 'Import and export',
  score: 'The score',
  app: 'Undo, commands, and options',
}

export const KINDS = Object.keys(KIND_WORD) as Kind[]
