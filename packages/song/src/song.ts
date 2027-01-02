// A song sheet as Gakufu keeps it: words with chord names over them, and riffs
// of tab where they stand. It is plain JSON with no staff and no notes. A place
// in a text is an index into its string, always at the start of a character.

import type { KeySignature, TimeSignature } from '@gakufu/core/chordText'
import type { StrumPattern } from './strum.ts'

// The newest version of a song that this Gakufu writes, and opens.
export const SONG_VERSION = 2

// Thrown when a text or a file is no song that can be opened. Its message is
// for the person who brought it.
export class SongError extends Error {}

export type PlacedChord = {
  at: number
  // As it is held: over a capo it sounds higher than its name.
  name: string
  // What is written right round the name, as the parentheses of "(Em)" or an
  // asterisk after it.
  before?: string
  after?: string
}

export type PlacedText = { at: number; text: string }

export type WordsLine = {
  kind: 'words'
  // Where a chord comes after the last word there are spaces up to it.
  text: string
  // From left to right, each over the character it stands at.
  chords: PlacedChord[]
  // What else is written over the words, as a bar line or "(hold)".
  over?: PlacedText[]
  // How often the line is played, when that is more than once.
  times?: number
}

// Chords with no words. The text is what stands between them, as spaces, bar
// lines, and "(hold)", and each chord goes in at its place there.
export type ChordsLine = {
  kind: 'chords'
  text: string
  chords: PlacedChord[]
  times?: number
}

export type Riff = {
  kind: 'riff'
  // Its lines of tab as they are typed, with whatever is lined up with them,
  // as chord names over the strings.
  text: string
}

export type Line =
  | WordsLine
  | ChordsLine
  | Riff
  // Something said to the player.
  | { kind: 'remark'; text: string }
  // The space between two verses that stand in one section.
  | { kind: 'blank' }

export type Section = {
  // As it is written: "Verse 1", "Chorus", or anything else.
  name?: string
  // How often it is played, when that is more than once.
  times?: number
  // None for one that is only named, which is played again as it was: see
  // `sectionsPlayed`.
  lines: Line[]
}

// The shape a sheet gives for a chord: the fret of each string counted from the
// capo, the lowest string first, and null for one that is not played.
export type ChordShape = { name: string; frets: (number | null)[] }

// How a song was written before it was moved to another key or over another
// capo. Moved back, it is written that way again, which the names it has now
// don't tell: the A# of one song and the Bb of another are both a B, one
// semitone up.
export type Unmoved = {
  key: KeySignature
  // Its chord names from first to last, each as often as it stood there.
  names: string[]
  // How many semitones higher the key is now and the names are, from 0 to 11.
  // A capo moves one without the other.
  keyUp: number
  namesUp: number
}

export type Song = {
  id: string
  schemaVersion: 1 | typeof SONG_VERSION
  title: string
  artist?: string
  // As it sounds, whatever the capo.
  key?: KeySignature
  time?: TimeSignature
  // Beats a minute, each as long as a beat of the time the song is in.
  tempo?: number
  // How many seconds it takes to play from its start to its end.
  duration?: number
  capo?: number
  // The MIDI note of each open string, the lowest first. Without it the guitar
  // is in standard tuning.
  tuning?: number[]
  strums?: StrumPattern[]
  // No name has two.
  shapes?: ChordShape[]
  // Only of a song that is moved.
  unmoved?: Unmoved
  sections: Section[]
}

// The version that a Gakufu has to know to keep all of a song. The first one had
// no `duration`, and would drop it without a word. A song without one is still
// written as that Gakufu opens it.
export function versionFor({
  duration,
}: Pick<Song, 'duration'>): Song['schemaVersion'] {
  return duration === undefined ? 1 : SONG_VERSION
}

// Where a line stands in a song, and where a chord does.
export type LinePlace = { section: number; line: number }
export type ChordPlace = LinePlace & { chord: number }
