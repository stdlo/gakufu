// The words for what the table of commands sorts by: what a command is
// for, and where its button stands.

import type { Kind, Place } from './command.ts'
import { pressedBy } from './pointer.ts'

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
const PLACE_WORD: Record<Place, string> = {
  top: 'top bar',
  edit: 'editing bar',
  more: '“More” on the editing bar',
  under: 'bar that a click on the music opens',
  measure: '“Measure” on the editing bar',
  score: '“This score” on the top bar',
  marks: '“Marks” on the editing bar',
  octaves: '“Octave lines” in “More”',
  rests: '“Rests” on the bar that a click on the music opens',
  transpose: '“Transpose” in “More”',
  help: 'Help',
}

// The same for a finger, which has a kit for what it touches, and in the
// kit's “+” the way to every command the kit has no button for.
const PLACE_BY_TOUCH: Record<Place, string> = {
  top: 'bar under the page',
  edit: '“+” while changing',
  more: '“+” while changing',
  under: '“+” while changing',
  measure: '“Measure” in “+”',
  score: '“This score” under the page',
  marks: '“Marks” in “+”',
  octaves: '“Octave lines” in “+”',
  rests: '“Everything else” in “+”',
  transpose: '“Transpose” in “+”',
  help: 'Help',
}

export function placeInWords(place: Place): string {
  return (pressedBy() === 'touch' ? PLACE_BY_TOUCH : PLACE_WORD)[place]
}
