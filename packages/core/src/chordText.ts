// What a song sheet takes from here: reading chord names, tab, tunings, and
// keys in a text, and moving a chord name. None of it knows of a score.

export { directiveIn, edgeOfTab, sectionOf } from './chordsheet/facts.ts'
export { setAside } from './chordsheet/aside.ts'
export {
  fittingKey,
  isKeyOfNames,
  keyIn,
  keyNamed,
  nameOfKey,
} from './chordsheet/key.ts'
export { hasChord, readLine, type SheetLine } from './chordsheet/lines.ts'
export { movedChordName } from './chordsheet/movedName.ts'
export { shapesIn } from './chordsheet/shapes.ts'
export { isObject, isOneOf, isText, isWithin, plainLine } from './fileValues.ts'
export {
  STANDARD_GUITAR_TUNING,
  type KeySignature,
  type TimeSignature,
} from './model.ts'
export {
  intervalForSemitones,
  isWrittenAsChord,
  pitchFromMidi,
  transposeKey,
} from './pitch.ts'
export { withoutSiteMarks, type StrumOnPage } from './sheetFragment.ts'
export type { SentSheet } from './sheetLink.ts'
export {
  chordsInBracket,
  isNoChord,
  splitSigns,
  type Mark,
} from './tab/chordLine.ts'
export {
  isDoubleSpaced,
  isStringOfTab,
  TabError,
  typedLines,
  withPlainSigns,
} from './tab/systems.ts'
export { semitonesAboveNames, tuningGiven } from './tab/tuning.ts'
export { capoIn, sectionIn, timeIn, titleIn } from './tab/words.ts'
