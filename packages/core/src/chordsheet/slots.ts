// The syllables of a line of words, and which chord stands on which.

import type { LyricText } from '../lyricText.ts'
import { chordsInBracket } from '../tab/chordLine.ts'
import type { Above, IsChordName } from '../tab/words.ts'

export type Syllable = LyricText

// A place in the music for one thing sung or played: a syllable, a chord,
// or a chord on its syllable.
export type Slot = {
  chord?: string
  // Whether a "%" plays the chord here again, as it was in the measure before.
  isAgain?: true
  syllable?: Syllable
  // Words at the end of its measure that lead into the next, and take no place
  // from what the measure has.
  leadIn?: Syllable
}

// A word is cut into syllables only where it is written with hyphens:
// "A-ma-zing" is three, and "Amazing" is one.
function syllablesOf(word: string): Above<Syllable>[] {
  return [...word.matchAll(/[^-]+-*/g)].map(({ 0: piece, index }) => ({
    column: index,
    value: {
      text: piece.replace(/-+$/, ''),
      ...(piece.endsWith('-') && { hyphenAfter: true }),
    },
  }))
}

// A syllable from its column to the column it ends before.
type Placed = Above<Syllable> & { end: number }

// The syllables of a line of words. A bar line among them is not sung.
export function syllablesIn(line: string): Placed[] {
  return [...line.matchAll(/[^\s|]+/g)].flatMap(({ 0: word, index }) =>
    syllablesOf(word).map(({ column, value }, at, all) => ({
      column: index + column,
      end: index + (all[at + 1]?.column ?? word.length),
      value,
    })),
  )
}

export function slotsOfWords(line: string): Slot[] {
  return syllablesIn(line).map(({ value }) => ({ syllable: value }))
}

// This many spaces between a chord's name and the word after it say that it
// is played before the word is sung. Fewer are a chord that is not lined up.
const SPACES_BEFORE_SINGING = 3

// Chords written over some words: each goes on the syllable its
// column stands over, or on the next one when it stands over a space close
// to it. A chord well before the next word, a second chord over one syllable,
// and a chord past the last word have a place of their own.
export function slotsUnder(
  chords: Above<string>[],
  syllables: Placed[],
): Slot[] {
  const slots: Slot[] = []
  let next = 0
  for (const { value: syllable, column, end } of syllables) {
    let chordBefore = chords[next]
    while (
      chordBefore &&
      chordBefore.column + chordBefore.value.length + SPACES_BEFORE_SINGING <=
        column
    ) {
      slots.push({ chord: chordBefore.value })
      next += 1
      chordBefore = chords[next]
    }
    const first = next
    for (let chord = chords[next]; chord && chord.column < end;) {
      slots.push(
        next === first
          ? { chord: chord.value, syllable }
          : { chord: chord.value },
      )
      next += 1
      chord = chords[next]
    }
    if (next === first) slots.push({ syllable })
  }
  for (const { value } of chords.slice(next)) slots.push({ chord: value })
  return slots
}

// Chords in brackets among the words, as ChordPro writes them: each goes
// on the syllable that follows it, and a bracket inside a word cuts the
// word into syllables there. A chord with another right after it, or with
// no word after it, has a place of its own.
export function slotsInline(
  line: string,
  isChordName: IsChordName,
): { slots: Slot[]; notes: number } {
  const slots: Slot[] = []
  let notes = 0
  // The chord that the next syllable will have.
  let waiting: string | undefined
  // The syllable a word is at, while nothing but brackets has come since.
  let open: Syllable | undefined
  for (const [piece] of line.matchAll(/\[[^\][]*\]|\s+|[^\s[]+/g)) {
    if (piece.startsWith('[') && piece.endsWith(']')) {
      const chords = chordsInBracket(piece, isChordName)
      if (chords.length === 0) notes += 1
      for (const chord of chords) {
        if (waiting) slots.push({ chord: waiting })
        waiting = chord
      }
    } else if (!piece.trim()) open = undefined
    else {
      const syllables = syllablesOf(piece).map(({ value }) => value)
      if (syllables.length > 0 && open) open.hyphenAfter = true
      for (const syllable of syllables) {
        slots.push(waiting ? { chord: waiting, syllable } : { syllable })
        waiting = undefined
      }
      open = syllables.at(-1) ?? open
    }
  }
  if (waiting) slots.push({ chord: waiting })
  return { slots, notes }
}
