// What plays the pieces of a book that are read into notes.

import { linesOn, type BookPage, type Part } from '@gakufu/pages'
import { INSTRUMENT_NAMES } from '../instrument.ts'

// Whether a piece has a line of one staff, which does not say what plays it.
export function hasOneStaff(pages: BookPage[], parts: Part[]): boolean {
  return parts
    .flatMap((part) => linesOn(part, pages))
    .some(({ staves }) => staves === 1)
}

// What most likely plays the lines of one staff: the piano, in a book that has
// it on two staves somewhere.
export function likelyInstrument(pages: BookPage[]): string {
  return pages.some(({ lines }) => lines.some(({ staves }) => staves > 1))
    ? INSTRUMENT_NAMES.piano
    : INSTRUMENT_NAMES.recorder
}
