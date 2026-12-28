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
  type SheetMeasure,
} from './measures.ts'
import { slotsInline, slotsOfWords, slotsUnder, syllablesIn } from './slots.ts'

export type Sheet = {
  // The index in the score of its first measure.
  first: number
  measures: SheetMeasure[]
  // Whether some of the measures are the text's own.
  hasBars: boolean
}

// Reads lines that are a chord sheet from the first to the last, with no
// heading among them.
export function readSheet(
  lines: SheetLine[],
  first: number,
  time: TimeSignature,
  isChordName: IsChordName,
  reporter: Reporter,
): Sheet {
  const measures: SheetMeasure[] = []
  let hasBars = false
  const add = (more: SheetMeasure[]) => {
    for (const measure of more) measures.push(measure)
  }
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    if (!line) continue
    const at = first + measures.length
    reportAside(line, at, reporter)
    if (line.kind === 'fact') {
      reporter.dropped('Lines that are not sung, such as comments', at)
    } else if (line.kind === 'words') {
      add(measuresOfLine(slotsOfWords(line.text), time))
    } else if (line.kind === 'inline') {
      const pieces = line.text.split(BAR_LINE)
      if (pieces.length > 1) hasBars = true
      for (const piece of pieces) {
        const { slots, notes } = slotsInline(piece, isChordName)
        if (notes > 0) {
          reporter.dropped(
            'Notes in brackets that are not chord names',
            at,
            notes,
          )
        }
        const measuresOf = pieces.length > 1 ? measuresOfBar : measuresOfLine
        add(measuresOf(slots, time))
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
        hasBars = true
        add(measuresInBars(marks, under?.text ?? '', time, before))
      } else if (under) {
        const chords = chordsAbove(line.chords)
        add(measuresOfLine(slotsUnder(chords, syllablesIn(under.text)), time))
      } else add(measuresOfChords(marks, before))
      if (under) {
        reportAside(under, at, reporter)
        index += 1
      }
    }
  }
  return { first, measures, hasBars }
}

// The chord names of a sheet, in order.
export function chordsOf({ measures }: Sheet): string[] {
  return measures.flatMap((measure) =>
    measure.flatMap(({ chord }) => (chord ? [chord] : [])),
  )
}
