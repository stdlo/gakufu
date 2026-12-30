// What is drawn on a note's heads: parentheses round one that is held down and
// not struck, and a larger head for one that is brought out of its chord.

import type { Event } from '@gakufu/core'
import {
  Modifier,
  Parenthesis,
  Stem,
  type BoundingBox,
  type StaveNote,
} from 'vexflow/bravura'
import { headIndexes } from './staveNote.ts'

// How much larger the head of a note that is brought out is than another.
const LARGE = 1.35

// A parenthesis that says where it stands. VexFlow leaves its own at the corner
// of the page as far as boxes go, and a note's box is stretched to its
// modifiers'.
class HeadParenthesis extends Parenthesis {
  override getBoundingBox(): BoundingBox {
    const { x, y } = this.checkAttachedNote().getModifierStartXY(
      this.getPosition(),
      this.checkIndex(),
      { forceFlagRight: true },
    )
    return this.getTextInk(x, y)
  }
}

export function addParentheses(drawn: StaveNote, event: Event): void {
  const heads = headIndexes(event)
  event.notes.forEach((note, index) => {
    if (!note.inParentheses) return
    for (const side of [Modifier.Position.LEFT, Modifier.Position.RIGHT]) {
      drawn.addModifier(new HeadParenthesis(side), heads[index] ?? 0)
    }
  })
}

// Makes the heads of the notes that are brought out larger, once no beam can
// turn the stem any more, which makes the heads anew. VexFlow has a stem that
// points up at the right edge of the lowest head, so every other head is moved
// to end there too.
export function enlargeHeads(drawn: StaveNote, event: Event): void {
  if (!event.notes.some(({ broughtOut }) => broughtOut)) return
  const heads = headIndexes(event)
  const usual = drawn.getGlyphWidth()
  event.notes.forEach(({ broughtOut }, index) => {
    const head = drawn.noteHeads[heads[index] ?? 0]
    if (broughtOut) head?.setFontSize(head.fontSizeInPoints * LARGE)
  })
  const isUp = drawn.getStemDirection() === Stem.UP
  if (isUp) {
    for (const head of drawn.noteHeads) {
      head.setXShift(drawn.getGlyphWidth() - head.getWidth())
    }
  }
  // The room of a large head that the lowest one does not take already.
  const more = usual * LARGE - drawn.getGlyphWidth()
  if (isUp) drawn.setLeftDisplacedHeadPx(drawn.getLeftDisplacedHeadPx() + more)
  else drawn.setRightDisplacedHeadPx(drawn.getRightDisplacedHeadPx() + more)
}
