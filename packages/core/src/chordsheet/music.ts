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
  withHeld,
  wordsLeadingIn,
  type SheetMeasure,
} from './measures.ts'
import type { Phrases } from './phrases.ts'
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
  // How many measures hold a chord that is written once for two.
  held: number
}

// Reads lines that are a chord sheet from the first to the last, with no
// heading among them.
export function readSheet(
  lines: SheetLine[],
  first: number,
  time: TimeSignature,
  isChordName: IsChordName,
  phrases: Phrases,
  reporter: Reporter,
): Sheet {
  const measures: SheetMeasure[] = []
  let hasBars = false
  // Whether the last measure has bar lines of the text's own.
  let isBarred = false
  const add = (more: SheetMeasure[], areBarred: boolean) => {
    for (const measure of more) measures.push(measure)
    isBarred = areBarred
    hasBars ||= areBarred
  }
  let held = 0
  // The measures of a line, with its chords that are held for one more.
  const addHeld = (line: SheetLine, more: SheetMeasure[]) => {
    const all = withHeld(more, phrases.get(line) ?? [])
    held += all.length - more.length
    add(all, false)
  }
  const addWords = (line: SheetLine, slots: Slot[]) => {
    const before = isBarred ? undefined : measures.at(-1)
    const leading = before ? wordsLeadingIn(slots, before, time) : 0
    before?.push(...slots.slice(0, leading))
    addHeld(line, measuresOfLine(slots.slice(leading), time, phrases.has(line)))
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
      const next = lines[index + 1]
      const under = next?.kind === 'words' && !next.section ? next : undefined
      const before = measures.at(-1)
      if (marks.some(({ kind }) => kind === 'bar')) {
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
