// A song sheet: words with chord names over them, and riffs of tab as they are
// typed. What makes a score of one and one of a score is in `score/`.

export { chordNames, chordsOf } from './chords.ts'
export {
  SONG_VERSION,
  SongError,
  type ChordPlace,
  type ChordShape,
  type ChordsLine,
  type Line,
  type LinePlace,
  type PlacedChord,
  type PlacedText,
  type Riff,
  type Section,
  type Song,
  type Unmoved,
  type WordsLine,
} from './song.ts'
export {
  heldName,
  HIGHEST_CAPO,
  moveChordAt,
  renameChord,
  renameChordAt,
  shownName,
  shownSong,
  transposeSong,
  withCapo,
  withoutChordAt,
  withoutLine,
} from './change.ts'
export { isChordName } from './chordNames.ts'
export { songToChordPro } from './chordPro.ts'
export { durationText, durationTimes, durationTyped } from './duration.ts'
export { newSong, withFields, type SongFields } from './fields.ts'
export {
  LARGEST_SONG_FILE,
  NewerSongError,
  songFromFile,
  songToFile,
} from './file.ts'
export { keyOf, semitonesAbove, stringNames } from './key.ts'
export {
  isTab,
  isTabAlone,
  readSentSheet,
  readSong,
  type SheetToRead,
} from './read/index.ts'
export { remarksAside } from './remarks.ts'
export { sectionsPlayed } from './sections.ts'
export {
  beatIn,
  beatsOf,
  DIVISIONS,
  stepsInQuarter,
  STROKES,
  strumFor,
  tempoOf,
  timeOf,
  type CountedStep,
  type Stroke,
  type StrumPattern,
} from './strum.ts'
export { placeInText, songText, withText } from './text.ts'
export type { Told } from './told.ts'
