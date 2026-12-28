// Chords that a sheet holds for two measures and writes once. A line of a
// song is mostly a phrase of four measures, so a line of three chords has its
// last chord held to make the four. Each line is told by itself.

import type { IsChordName } from '../tab/words.ts'
import type { SheetLine } from './lines.ts'
import { slotsInline } from './slots.ts'

export type HeldChords = {
  // The chords the line names.
  chords: string[]
  // Which of them, counted from 0, are held for a second measure.
  held: number[]
  // Why a line of three has none: what it says itself of how long its chords
  // last.
  reason?: string
}

function chordsIn(line: SheetLine, isChordName: IsChordName): string[] {
  if (line.kind === 'inline') {
    const { slots } = slotsInline(line.text, isChordName)
    return slots.flatMap(({ chord }) => chord ?? [])
  }
  return (line.chords?.marks ?? []).flatMap((mark) =>
    mark.kind === 'chord' ? [mark.name] : [],
  )
}

function ownLengths(line: SheetLine, chords: string[]): string | undefined {
  const marks = line.chords?.marks ?? []
  const hasBars =
    marks.some(({ kind }) => kind === 'bar') ||
    (line.kind === 'inline' && line.text.includes('|'))
  if (hasBars) return 'it has bar lines'
  if (marks.some(({ kind }) => kind !== 'chord')) {
    return 'it writes how long its chords last'
  }
  const isDoubled = chords.some((name, index) => name === chords[index - 1])
  return isDoubled ? 'it names a chord twice in a row' : undefined
}

// The chords a line holds for a second measure: the last of three, and of each
// half of a line that has the same three twice, as an intro may.
export function heldChords(
  line: SheetLine,
  isChordName: IsChordName,
): HeldChords {
  const chords = chordsIn(line, isChordName)
  const isTwice =
    chords.length === 6 &&
    chords.slice(0, 3).join(' ') === chords.slice(3).join(' ')
  if (chords.length !== 3 && !isTwice) return { chords, held: [] }
  const reason = ownLengths(line, chords)
  if (reason) return { chords, held: [], reason }
  return { chords, held: isTwice ? [2, 5] : [2] }
}
