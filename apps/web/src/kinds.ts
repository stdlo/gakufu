// The words for what the table of commands sorts by: what a command is
// for, and where its button stands.

import type { Kind, Place } from './command.ts'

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

// Where a button stands, as Help says it.
export const PLACE_WORD: Record<Place, string> = {
  top: 'top bar',
  edit: 'editing bar',
  under: 'bar under the score',
  measure: '“Measure” on the editing bar',
  score: '“Score” on the top bar, or on a phone the editing bar',
  marks: '“Marks” on the editing bar',
  rests: '“Rests” on the bar under the score',
  transpose: '“Transpose” on the editing bar',
  options: 'Options',
  help: 'Help',
}
