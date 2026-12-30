// What a chord's name is, and what else may stand right round one.

import { isNoChord, isWrittenAsChord, splitSigns } from '@gakufu/core/chordText'
import { chordTones } from '@gakufu/theory'
import type { PlacedChord } from './song.ts'

// Longer than any chord's name.
export const LONGEST_NAME = 24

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
