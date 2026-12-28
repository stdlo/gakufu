// What the words around a tab say, sorted into what the score takes from them
// and what the report tells of.

import type { TimeSignature } from '../model.ts'
import type { Reporter } from '../musicxml/report.ts'
import type { TabBar } from './bars.ts'
import { chordLineIn, chordsAbove } from './chordLine.ts'
import { areLettered } from './rhythm.ts'
import type { System } from './systems.ts'
import { tuningIn } from './tuning.ts'
import {
  capoIn,
  lengthsIn,
  sectionIn,
  timeIn,
  titleIn,
  type Above,
  type IsChordName,
} from './words.ts'

// What is written right over a system, and which of its lines that was.
export type Over = {
  chords: Above<string>[]
  // Words among the chords.
  strays: number
  letters: Above<number>[] | undefined
  used: Set<string>
}

// Looks through the lines right over a system, the nearest first, up to a
// blank one.
export function readOver(
  { above }: System,
  bars: TabBar[],
  isChordName: IsChordName,
): Over {
  const over: Over = {
    chords: [],
    strays: 0,
    letters: undefined,
    used: new Set(),
  }
  const last = above.findLastIndex((line) => line.trim())
  const blank = above.findLastIndex((line, at) => at < last && !line.trim())
  for (const line of above.slice(blank + 1, last + 1).toReversed()) {
    const letters = over.letters ? undefined : lengthsIn(line)
    if (letters && areLettered(bars, letters)) {
      over.letters = letters
      over.used.add(line)
      continue
    }
    const found =
      over.chords.length > 0 ? undefined : chordLineIn(line, isChordName)
    if (found) {
      over.chords = chordsAbove(found)
      over.strays = found.strays
      over.used.add(line)
    }
  }
  return over
}

type Facts = {
  title: string
  capo: number | undefined
  time: TimeSignature | undefined
  tuning: number[] | undefined
  used: Set<string>
}

// What the words before and after the music say of the whole piece.
export function readFacts(
  before: string[],
  after: string[],
  strings: number,
  isChordName: IsChordName,
): Facts {
  const facts: Facts = {
    title: '',
    capo: undefined,
    time: undefined,
    tuning: undefined,
    used: new Set(),
  }
  for (const line of [...before, ...after]) {
    const capo = capoIn(line)
    const time = timeIn(line)
    const tuning = tuningIn(line, strings)
    facts.capo ??= capo
    facts.time ??= time
    facts.tuning ??= tuning
    if (capo || time || tuning) facts.used.add(line)
  }
  const title = before.find(
    (line) =>
      !facts.used.has(line) &&
      !sectionIn(line) &&
      !chordLineIn(line, isChordName) &&
      !lengthsIn(line) &&
      titleIn(line),
  )
  if (title) {
    facts.title = titleIn(title) ?? ''
    facts.used.add(title)
  }
  return facts
}

// Tells of the words around the music that the score has no place for.
export function reportWords(
  lines: string[],
  used: Set<string>[],
  bar: number,
  isChordName: IsChordName,
  reporter: Reporter,
): void {
  for (const line of lines) {
    if (!line.trim() || used.some((those) => those.has(line))) continue
    const section = sectionIn(line)
    if (section) reporter.dropped(`Section name "${section}"`, bar)
    else if (chordLineIn(line, isChordName)) {
      reporter.dropped('Lines of chord names that are not over a tab', bar)
    } else {
      reporter.dropped('Lines of words, such as lyrics and comments', bar)
    }
  }
}
