// Which measures of a line stand where they stood, as they were, so that an edit
// to one of them has no other laid out or drawn again.

import type { LaidOutMeasure, SystemMarks, SystemMeasures } from './layOut.ts'
import { SYSTEM_INDENT } from './layOut.ts'
import { sameInputs } from './measures.ts'
import type { Onset } from './onsets.ts'

// A line as it is to be laid out, or as it was: the place of each of its
// measures, what decides how each is drawn, and what is drawn besides them.
export type PlacedLine = {
  place: Pick<SystemMeasures, 'line' | 'widths' | 'onsets'>
  music: unknown[][]
  marks: SystemMarks
}

// Whether the notes of a measure go where they are. `put` and `wasPut` are the
// places they are given and were given, for a measure whose notes are not
// spaced for its width alone.
function isSpacedSo(
  put: Onset[] | undefined,
  wasPut: Onset[] | undefined,
  were: Onset[],
): boolean {
  if (!put) return !wasPut
  return (
    put.length === were.length &&
    put.every(({ x }, index) => x === were[index]?.x)
  )
}

// The measures of a line that are laid out already as they would be now, each
// at its place along the line, with nothing for the others. `laidOut` has those
// of the line as it `was`.
export function keptMeasures(
  { place, music, marks }: PlacedLine,
  was: PlacedLine,
  laidOut: LaidOutMeasure[],
): (LaidOutMeasure | undefined)[] {
  if (
    place.line.first !== was.place.line.first ||
    marks.octaveMarks !== was.marks.octaveMarks
  ) {
    return []
  }
  let left = SYSTEM_INDENT
  return place.widths.map((width, offset) => {
    const start = left
    left += width
    const before = laidOut[offset]
    const isSame =
      before !== undefined &&
      before.measure.left === start &&
      was.place.widths[offset] === width &&
      // Only the first measure of a line has its number.
      (offset > 0 || marks.number === was.marks.number) &&
      sameInputs(was.music[offset], music[offset] ?? []) &&
      isSpacedSo(
        place.onsets?.[offset],
        was.place.onsets?.[offset],
        before.measure.spacing.onsets,
      )
    return isSame ? before : undefined
  })
}
