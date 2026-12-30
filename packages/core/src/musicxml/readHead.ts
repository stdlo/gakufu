// Reads how the head of a note is printed: in parentheses, and larger or
// bolder than the other heads of its chord, which brings it out of them.

import type { Note } from '../model.ts'
import type { MeasureReader, RawEvent } from './rawPart.ts'
import { child, toNumber, type XmlElement } from './xml.ts'

// The sizes a note's type may name, as shares of the usual one.
const TYPE_SIZES: Record<string, number> = {
  cue: 2 / 3,
  'grace-cue': 2 / 3,
  large: 4 / 3,
}

export function isInParentheses(element: XmlElement): boolean {
  return child(element, 'notehead')?.attributes['parentheses'] === 'yes'
}

// How large a note's head is printed, as a share of the usual size.
function headSize({ part }: MeasureReader, element: XmlElement): number {
  const type = child(element, 'type')?.attributes['size'] ?? 'full'
  const points = toNumber(child(element, 'notehead')?.attributes['font-size'])
  return (TYPE_SIZES[type] ?? 1) * ((points ?? part.musicFont) / part.musicFont)
}

// Whether a head says by itself that its note is brought out.
function isLargeOrBold(element: XmlElement): boolean {
  return (
    child(element, 'type')?.attributes['size'] === 'large' ||
    child(element, 'notehead')?.attributes['font-weight'] === 'bold'
  )
}

// Adds a note to the heads of its event, and says of each of them whether it
// is brought out. A book may print those that are not in small notes, so a
// head is also large beside a smaller one of its chord.
export function readHead(
  reader: MeasureReader,
  element: XmlElement,
  raw: RawEvent,
  note: Note,
): void {
  if (isLargeOrBold(element)) note.broughtOut = true
  raw.headSizes.set(note, headSize(reader, element))
  const smallest = Math.min(...raw.headSizes.values())
  for (const [other, size] of raw.headSizes) {
    if (size > smallest) other.broughtOut = true
  }
}
