// The box of a sign that is drawn beside a note as one of the kinds VexFlow
// has.

import { BoundingBox, type Modifier } from 'vexflow/bravura'

// VexFlow leaves some signs at the corner of the page as far as boxes go, and a
// note's box is stretched to its signs'. This one is on its head, so that a
// note is as wide with the sign as without.
export function boxOnHead(sign: Modifier): BoundingBox {
  const note = sign.checkAttachedNote()
  const y = note.getYs()[sign.checkIndex()]
  return new BoundingBox(note.getAbsoluteX(), y ?? 0, 0, 0)
}
