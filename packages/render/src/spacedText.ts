// Text over or under a note, with its room kept where it is drawn.

import {
  Note,
  TextNote,
  type NoteMetrics,
  type RenderContext,
  type TextDynamics,
} from 'vexflow/bravura'
import type { Box } from './clearance.ts'

// VexFlow draws a text note three lines above the line it is given.
const LINE_OFFSET = 3

// Draws the text of a note on a line of its staff.
export function drawTextOn(
  ctx: RenderContext,
  note: TextNote | TextDynamics,
  line: number,
): void {
  note
    .setLine(line + LINE_OFFSET)
    .setContext(ctx)
    .drawWithStyle()
}

// The least room between the texts of two notes on one row, about a space
// between words at their size.
const GAP = 4

// VexFlow draws a text note from the middle of the widest head of its beat,
// but keeps the text's room from that head's left edge, and lets the texts
// of two beats touch. So words under a rest ran into the words of a beat
// with no head of its own, by half the rest's width. This keeps the room
// the text is drawn in, with half the gap on either side.
// TODO: use TextNote itself once VexFlow keeps a text note's room where it
// draws the text.
export class SpacedText extends TextNote {
  override getMetrics(): NoteMetrics {
    const width = this.getWidth()
    let head = 0
    for (const one of this.checkTickContext().getTickables()) {
      if (one instanceof Note) head = Math.max(head, one.getGlyphWidth())
    }
    const isCentred = this.justification === TextNote.Justification.CENTER
    // Where the text starts, from the beat's own place. VexFlow centres it as
    // if it were wider by the signs beside the heads of its beat.
    const start = head / 2 - (isCentred ? width / 2 : 0)
    // Every measure asks this of every text several times as a score opens,
    // so it is written out whole, with no list made and no second sum.
    return {
      width,
      glyphWidth: this.getGlyphWidth(),
      glyphPx: 0,
      notePx: start + this.width + GAP / 2,
      modLeftPx: 0,
      modRightPx: 0,
      leftDisplacedHeadPx: Math.max(GAP / 2 - start, 0),
      rightDisplacedHeadPx: 0,
    }
  }

  // Where the text is drawn, once it is. The box VexFlow gives a text that has
  // no anchor starts at the corner of the page. A centred text starts half the
  // note's width before the middle of the note's place in its beat, and that
  // width has the signs beside the beat's heads in it, which the text itself
  // has not.
  drawnBox(): Box {
    const ink = this.getBoundingBox()
    const isCentred = this.justification === TextNote.Justification.CENTER
    const beat = this.checkTickContext().getMetrics().glyphPx / 2
    return {
      x: this.getAbsoluteX() + beat - (isCentred ? this.getWidth() / 2 : 0),
      y: this.checkStave().getYForLine(this.line - LINE_OFFSET) + ink.getY(),
      w: ink.getW(),
      h: ink.getH(),
    }
  }
}
