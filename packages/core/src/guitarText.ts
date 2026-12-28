// A guitarist's text into a score: a tab, or a chord sheet.

import { importChordSheet, type ChordTones } from './chordsheet/index.ts'
import type { Score } from './model.ts'
import type { ImportReport } from './musicxml/report.ts'
import { holdsTab, importTab } from './tab/index.ts'

// Reads a text that has rows of strings as a tab, with any chord names over
// them, and any other text as a chord sheet.
export function importGuitarText(
  text: string,
  id: string,
  chordTones: ChordTones,
): { score: Score; report: ImportReport } {
  return holdsTab(text)
    ? importTab(text, id, (name) => chordTones(name) !== undefined)
    : importChordSheet(text, id, chordTones)
}
