// Chords that a sheet holds for two measures and writes once. A line of a
// song is mostly a phrase of four measures, so a line of three chords has its
// last chord held to make the four, unless the next line has the fourth. Each
// line is told by itself and that next one, whatever else the sheet has.

import type { IsChordName } from '../tab/words.ts'
import type { SheetLine } from './lines.ts'
import { sectionOf } from './facts.ts'
import { slotsInline } from './slots.ts'

export type HeldChords = {
  // The chords the line names.
  chords: string[]
  // Which of them, counted from 0, are held for a second measure.
  held: number[]
  // Why a line of three has none: what it says itself of how long its chords
  // last, or a fourth chord after it.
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

// The chord that is alone on the next line that is not blank, when it is none
// of these three and no section starts there.
function fourthChord(
  three: string[],
  after: SheetLine[],
  isChordName: IsChordName,
): string | undefined {
  const next = after.find(
    (line) => line.kind !== 'blank' || sectionOf(line) !== undefined,
  )
  if (!next || sectionOf(next) !== undefined) return undefined
  const [chord, ...others] = chordsIn(next, isChordName)
  const isAlone = chord !== undefined && others.length === 0
  return isAlone && !three.includes(chord) ? chord : undefined
}

// The chords a line holds for a second measure: the last of three, and of each
// half of a line that has the same three twice, as an intro may. `after` are
// the lines after it and the words sung to it.
export function heldChords(
  line: SheetLine,
  after: SheetLine[],
  isChordName: IsChordName,
): HeldChords {
  const chords = chordsIn(line, isChordName)
  const isTwice =
    chords.length === 6 &&
    chords.slice(0, 3).join(' ') === chords.slice(3).join(' ')
  if (chords.length !== 3 && !isTwice) return { chords, held: [] }
  const reason = ownLengths(line, chords)
  if (reason) return { chords, held: [], reason }
  const fourth = isTwice ? undefined : fourthChord(chords, after, isChordName)
  if (fourth) {
    const why = `the next line has a fourth chord alone, ${fourth}`
    return { chords, held: [], reason: why }
  }
  return { chords, held: isTwice ? [2, 5] : [2] }
}
