// What stands around a tab: the chord names and the letters for its rhythm
// right over a system, and which of the lines between two systems tell of
// them and which are a chord sheet.

import { sectionOf } from '../chordsheet/facts.ts'
import { hasChord, isMusic, type SheetLine } from '../chordsheet/lines.ts'
import type { TabBar } from './bars.ts'
import { chordsAbove } from './chordLine.ts'
import { areLettered } from './rhythm.ts'
import { lengthsIn, type Above } from './words.ts'

// What is written right over a system.
export type Over = {
  chords: Above<string>[]
  letters: Above<number>[] | undefined
  // The line the letters are on.
  lettered: SheetLine | undefined
  // The first of the lines before the system that is about it, as the
  // section it is named for or a word on how to play it.
  from: number
}

const SUNG_SECTION = /verse|chorus|bridge|refrain|hook/i

// Whether the lines from the name of a section on are words of a song: those
// of a verse or a chorus, with a blank line between them and the strings.
// Words under any other name, such as "Intro", tell how to play it.
function isSung(lines: SheetLine[]): boolean {
  const [first] = lines
  const last = lines.at(-1)
  return (
    first !== undefined &&
    last !== undefined &&
    SUNG_SECTION.test(sectionOf(first) ?? '') &&
    lines.some(({ kind }) => kind === 'words') &&
    isEmpty(last)
  )
}

function isEmpty(line: SheetLine): boolean {
  return line.kind === 'blank' && line.section === undefined
}

// Looks through the last lines before a system, up to a blank one or the
// name of a section. A line of chords is the system's when nothing but
// letters is between them, or when it is the only one and what is between
// them is words sung to the tab. Any other is over words of its own.
export function readOver(above: SheetLine[], bars: TabBar[]): Over {
  const last = above.findLastIndex((line) => !isEmpty(line))
  const start = Math.max(
    above.findLastIndex((line) => sectionOf(line) !== undefined),
    above.findLastIndex((line, at) => at < last && isEmpty(line)) + 1,
  )
  const lines = above.slice(start, last + 1)
  const isRightOver = last === above.length - 1

  const lettered = lines.findLast((line) => {
    const letters = lengthsIn(line.text)
    return letters && areLettered(bars, letters)
  })
  const unlettered = lines.filter((line) => line !== lettered)
  const chordLines = unlettered.filter(hasChord)
  const nearest = chordLines.at(-1)
  const isTheirs =
    nearest?.chords !== undefined &&
    (nearest === unlettered.at(-1) || (isRightOver && chordLines.length === 1))

  const isAllTheirs = isTheirs
    ? chordLines.length === 1
    : chordLines.length === 0 && isRightOver
  const firstTheirs = above.findIndex(
    (line) => line === lettered || (isTheirs && line === nearest),
  )
  let from = firstTheirs === -1 ? above.length : firstTheirs
  if (isAllTheirs) from = start
  // A section with no chords before the system is the system's, unless it is
  // sung.
  const section = above.findLastIndex(
    (line, at) => at <= from && sectionOf(line) !== undefined,
  )
  const named = section === -1 ? [] : above.slice(section, from)
  if (section !== -1 && !named.some(hasChord) && !isSung(named)) {
    from = section
  }
  return {
    chords: isTheirs && nearest.chords ? chordsAbove(nearest.chords) : [],
    letters: lettered && lengthsIn(lettered.text),
    lettered,
    from,
  }
}

// The lines between two systems, before the first, or after the last.
export type Gap = {
  // Up to the first name of a section or line of chords: about the system
  // before, or the song's heading.
  before: SheetLine[]
  sheet: SheetLine[]
  // About the system after.
  after: SheetLine[]
}

export function splitGap(lines: SheetLine[], from: number): Gap {
  const first = lines.findIndex(
    (line) => sectionOf(line) !== undefined || hasChord(line),
  )
  const lead = first === -1 ? lines.length : first
  const sheet = lines.slice(lead, Math.max(lead, from))
  return sheet.some(isMusic)
    ? {
        before: lines.slice(0, lead),
        sheet,
        after: lines.slice(lead + sheet.length),
      }
    : { before: lines.slice(0, lead), sheet: [], after: lines.slice(lead) }
}
