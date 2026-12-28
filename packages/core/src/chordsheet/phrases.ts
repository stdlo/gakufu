// Lines of chords that are phrases of four measures, as most lines of a song
// with three or four chords are. One of three has its last chord held for two
// measures, which a sheet writes once.

import type { IsChordName } from '../tab/words.ts'
import { sectionOf } from './facts.ts'
import type { SheetLine } from './lines.ts'
import { slotsInline } from './slots.ts'

// The lines that are phrases, on which each chord has a measure of its own, and
// for each which of its chords, counted from 0, are held for one more.
export type Phrases = Map<SheetLine, number[]>

type Line = { line: SheetLine; chords: string[] }

function chordsIn(line: SheetLine, isChordName: IsChordName): string[] {
  if (line.kind === 'inline') {
    const { slots } = slotsInline(line.text, isChordName)
    return slots.flatMap(({ chord }) => chord ?? [])
  }
  return (line.chords?.marks ?? []).flatMap((mark) =>
    mark.kind === 'chord' ? [mark.name] : [],
  )
}

// Whether a line says itself how long a chord is held: with a bar line, a
// beat, a "%", or the chord's name twice.
function writesLengths({ line, chords }: Line): boolean {
  return (
    (line.kind === 'inline' && line.text.includes('|')) ||
    line.chords?.marks.some(({ kind }) => kind !== 'chord') === true ||
    chords.some((name, index) => name === chords[index - 1])
  )
}

// A line's phrases of three chords: a line of three, or of the same three
// twice, as an intro may be.
function threesIn(chords: string[]): string[][] {
  const threes = [chords.slice(0, 3), chords.slice(3)]
  if (chords.length === 3) return threes.slice(0, 1)
  const isTwice =
    chords.length === 6 && threes[0]?.join(' ') === threes[1]?.join(' ')
  return isTwice ? threes : []
}

// The phrases of a sheet. There are none in one that says itself how long
// chords are held. Three chords that anywhere in the sheet go on to a fourth,
// on their line or alone on the next, have none that is held.
export function findPhrases(
  lines: SheetLine[],
  isChordName: IsChordName,
): Phrases {
  const read = lines
    .map((line) => ({ line, chords: chordsIn(line, isChordName) }))
    .filter(
      ({ line, chords }) =>
        chords.length > 0 || line.chords || sectionOf(line) !== undefined,
    )
  if (read.some(writesLengths)) return new Map()
  const goingOn = new Set(
    read.flatMap(({ chords }, index) => {
      const next = read[index + 1]
      const isEndedByNext =
        chords.length === 3 &&
        next?.chords.length === 1 &&
        sectionOf(next.line) === undefined
      return chords.length === 4 || isEndedByNext
        ? [chords.slice(0, 3).join(' ')]
        : []
    }),
  )
  const phrases: Phrases = new Map()
  for (const { line, chords } of read) {
    const threes = threesIn(chords)
    if (threes.length === 0 && chords.length !== 4) continue
    const held = threes.flatMap((three, index) =>
      goingOn.has(three.join(' ')) ? [] : [index * 3 + 2],
    )
    phrases.set(line, held)
  }
  return phrases
}
