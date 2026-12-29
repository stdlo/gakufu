// Text over or under a note, with its room kept where it is drawn.

import { Note, TextNote, type NoteMetrics } from 'vexflow/bravura'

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
}
