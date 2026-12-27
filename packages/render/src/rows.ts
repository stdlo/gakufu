// How much room a staff needs above and below its five lines on one
// system, and the lines its text sits on, worked out from the notes
// alone so a system's height is known before it is drawn.

import { staffLine, type MeasureMeta, type StaffMeasure } from '@gakufu/core'
import type { TextRows } from './engrave.ts'

// One staff space in drawing units; VexFlow's staff lines are 10 apart.
export const SPACE = 10

const VERSE_STEP = 1.8

export type StaffRows = {
  // Drawing units from the top line up, and from the bottom line down.
  above: number
  below: number
  text: TextRows
}

export function staffRows(
  measures: StaffMeasure[],
  metas: MeasureMeta[],
  isTopStaff: boolean,
): StaffRows {
  let highest = 0
  let lowest = 8
  let verses = 0
  let hasChordSymbols = false
  let hasDynamics = false
  for (const measure of measures) {
    for (const voice of measure.voices) {
      for (const event of voice.events) {
        for (const note of event.notes) {
          const line = staffLine(measure.clef, note)
          highest = Math.min(highest, line)
          lowest = Math.max(lowest, line)
        }
        hasChordSymbols ||= event.chordSymbol !== undefined
        hasDynamics ||= event.dynamic !== undefined
        for (const lyric of event.lyrics ?? []) {
          verses = Math.max(verses, lyric.verse)
        }
      }
    }
  }
  // Tempo marks and ending brackets are drawn over the top staff only.
  const hasMarks =
    isTopStaff &&
    metas.some((meta) => meta.tempo !== undefined || meta.ending !== undefined)
  const notesAbove = -highest / 2
  const notesBelow = (lowest - 8) / 2
  const chordRoom = hasChordSymbols ? 2.2 : 0
  const dynamicsRoom = hasDynamics ? 2.5 : 0
  const lyricsRoom = verses > 0 ? verses * VERSE_STEP + 1.2 : 0
  return {
    above: (notesAbove + 2.5 + chordRoom + (hasMarks ? 3 : 0)) * SPACE,
    below: (notesBelow + 2.5 + dynamicsRoom + lyricsRoom) * SPACE,
    text: {
      chordSymbols: -(notesAbove + 1.5),
      marks: -(notesAbove + 1.5 + chordRoom + 2.4),
      dynamics: 4 + notesBelow + 2.8,
      lyrics: 4 + notesBelow + dynamicsRoom + 2.6,
      verseStep: VERSE_STEP,
    },
  }
}
