// What a chord's name is, and what else may stand right round one.

import { isNoChord, isWrittenAsChord, splitSigns } from '@gakufu/core/chordText'
import { chordTones } from '@gakufu/theory'
import type { PlacedChord } from './song.ts'

// Longer than any chord's name that is typed, which is of 24 letters at most,
// with room for the flats of its root and its bass once it is moved.
export const LONGEST_NAME = 28

// Whether a word is the name of a chord whose notes are known, which is what
// tells a chord from a word in a text.
export function isKnownChord(name: string): boolean {
  return chordTones(name) !== undefined
}

// Whether a song may have this name over its words: a chord's, known or only
// written as one is, or "N.C." for none.
export function isChordName(name: string): boolean {
  return (
    name.length <= LONGEST_NAME &&
    !/[\s[\]]/.test(name) &&
    (isNoChord(name) || isWrittenAsChord(name) || isKnownChord(name))
  )
}

// What may come after the root of a chord, known or not, as in "am", "G△7", and
// "C7(no3rd)". The words "add" and "Fine" and the letters "D.S." have none.
const AFTER_ROOT =
  String.raw`(?:$|[\d(+°øØΔ△∆^]|[/-](?:\d|\(|[A-Ga-g]?[#b♯♭]?$)|` +
  String.raw`(?:m(?:aj|M|sus|add)|maj(?:or)?|min(?:or)?|ma|mi|m|M|dim|aug|sus|` +
  String.raw`add|alt|omit|o(?=\d))(?![A-Za-z]))`
const LIKE_CHORD = new RegExp(
  String.raw`^[A-Ga-g](?:##|bb|[#b♯♭])?${AFTER_ROOT}`,
)
// "H" is the German B, and the others are Russian letters that look like roots.
const LIKE_CHORD_OF_NO_ROOT = new RegExp(`^[HhАВСЕН]${AFTER_ROOT}`)

// Whether a word that stands among chords, and is none that is known here, is
// written as one all the same: it starts with a root. An "a" alone is a word.
export function looksLikeChord(word: string): boolean {
  return word !== 'a' && word.length <= LONGEST_NAME && LIKE_CHORD.test(word)
}

// Whether a word may name a chord, though it may as well be a word, or its root
// is none that is known here.
export function mayBeChord(word: string): boolean {
  return (
    word === 'a' || looksLikeChord(word) || LIKE_CHORD_OF_NO_ROOT.test(word)
  )
}

// A chord as it is typed, with the signs round its name. Brackets only say
// that it is a chord, and are left off.
export function chordTyped(token: string): Omit<PlacedChord, 'at'> {
  const { before, name, after } = splitSigns(token)
  const opening = before.replaceAll('[', '')
  const closing = after.replaceAll(']', '')
  return {
    name,
    ...(opening && { before: opening }),
    ...(closing && { after: closing }),
  }
}

export function typedChord({ before = '', name, after = '' }: PlacedChord) {
  return before + name + after
}
