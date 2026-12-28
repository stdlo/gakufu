// The lines of a chord sheet into measures, and what the score has no place
// for into the report.

import type { TimeSignature } from '../model.ts'
import type { Reporter } from '../musicxml/report.ts'
import { BAR_LINE, chordsAbove } from '../tab/chordLine.ts'
import type { IsChordName } from '../tab/words.ts'
import { reportAside } from './facts.ts'
import type { SheetLine } from './lines.ts'
import {
  measuresInBars,
  measuresOfBar,
  measuresOfChords,
  measuresOfLine,
  withLeadIn,
  wordsLeadingIn,
  type SheetMeasure,
} from './measures.ts'
import { heldChords } from './phrases.ts'
import {
  slotsInline,
  slotsOfWords,
  slotsUnder,
  syllablesIn,
  type Slot,
} from './slots.ts'

export type Sheet = {
  // The index in the score of its first measure.
  first: number
  measures: SheetMeasure[]
  // Whether some of the measures are the text's own.
  hasBars: boolean
  // Which of its measures hold a chord that is written once for two.
  held: number[]
}

// Reads lines that are a chord sheet from the first to the last, with no
// heading among them. With `holdsLast` the last chord of a line of three is
// held for a second measure.
export function readSheet(
  lines: SheetLine[],
  first: number,
  time: TimeSignature,
  isChordName: IsChordName,
  holdsLast: boolean,
  reporter: Reporter,
): Sheet {
  const measures: SheetMeasure[] = []
  // The words at a line, which a line of chords over them is sung to.
  const wordsAt = (index: number): SheetLine | undefined => {
    const line = lines[index]
    return line?.kind === 'words' && !line.section ? line : undefined
  }
  let hasBars = false
  // Whether the last measure has bar lines of the text's own.
  let isBarred = false
  const add = (more: SheetMeasure[], areBarred: boolean) => {
    for (const measure of more) measures.push(measure)
    isBarred = areBarred
    hasBars ||= areBarred
  }
  const held: number[] = []
  // The lines after one, and after the words sung to its chords.
  const linesAfter = (line: SheetLine): SheetLine[] => {
    const next = lines.indexOf(line) + 1
    return lines.slice(line.chords && wordsAt(next) ? next + 1 : next)
  }
  // Tells why a line of three chords holds none of them.
  const holdsOf = (line: SheetLine): number[] => {
    if (!holdsLast) return []
    const {
      chords,
      held: holds,
      reason,
    } = heldChords(line, linesAfter(line), isChordName)
    if (reason) {
      reporter.changed(
        `“${chords.join(' ')}”: no chord of this line is held for a second ` +
          `measure, since ${reason}`,
        first + measures.length,
      )
    }
    return holds
  }
  // Adds a line's measures, the chords it holds each with one more.
  const addHeld = (line: SheetLine, more: SheetMeasure[]) => {
    const holds = holdsOf(line)
    let chords = 0
    for (const measure of more) {
      add([measure], false)
      const chord = measure[0]?.chord
      if (chord === undefined) continue
      if (holds.includes(chords)) {
        held.push(measures.length)
        add([[{ chord }]], false)
      }
      chords += 1
    }
  }
  const addWords = (line: SheetLine, slots: Slot[]) => {
    const before = isBarred ? undefined : measures.at(-1)
    const leading = before ? wordsLeadingIn(slots) : 0
    if (before) {
      measures.splice(-1, 1, withLeadIn(before, slots.slice(0, leading)))
    }
    addHeld(line, measuresOfLine(slots.slice(leading), time))
  }
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    if (!line) continue
    const at = first + measures.length
    reportAside(line, at, reporter)
    if (line.kind === 'fact') {
      reporter.dropped('Lines that are not sung, such as comments', at)
    } else if (line.kind === 'words') {
      addWords(line, slotsOfWords(line.text))
    } else if (line.kind === 'inline') {
      const pieces = line.text.split(BAR_LINE)
      if (pieces.length > 1) holdsOf(line)
      for (const piece of pieces) {
        const { slots, notes } = slotsInline(piece, isChordName)
        if (notes > 0) {
          reporter.dropped(
            'Notes in brackets that are not chord names',
            at,
            notes,
          )
        }
        if (pieces.length > 1) add(measuresOfBar(slots, time), true)
        else addWords(line, slots)
      }
    } else if (line.chords) {
      const { marks } = line.chords
      const again = marks.filter(({ kind }) => kind === 'again').length
      if (again > 0) {
        reporter.changed(
          '“%” signs, written out as the measure before',
          at,
          again,
        )
      }
      const under = wordsAt(index + 1)
      const before = measures.at(-1)
      if (marks.some(({ kind }) => kind === 'bar')) {
        holdsOf(line)
        add(measuresInBars(marks, under?.text ?? '', time, before), true)
      } else if (under) {
        const chords = chordsAbove(line.chords)
        addWords(line, slotsUnder(chords, syllablesIn(under.text)))
      } else addHeld(line, measuresOfChords(marks, before))
      if (under) {
        reportAside(under, at, reporter)
        index += 1
      }
    }
  }
  return { first, measures, hasBars, held }
}

// The chord names of a sheet, in order.
export function chordsOf({ measures }: Sheet): string[] {
  return measures.flatMap((measure) =>
    measure.flatMap(({ chord }) => (chord ? [chord] : [])),
  )
}
