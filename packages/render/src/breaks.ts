// The breath mark and the caesura after a note, each drawn here in the
// music font: the comma over the staff, and the two strokes through its
// top line.

import type { Break } from '@gakufu/core'
import { Element, type RenderContext } from 'vexflow/bravura'
import { endOf, type Marked } from './marks.ts'
import { SPACE } from './space.ts'

const SIGNS: Record<Break, string> = { breath: '\uE4CE', caesura: '\uE4D1' }

// How far before the next note or the barline the sign ends.
const GAP = SPACE

// How far under the staff's top line each sign is written, which the font
// draws up from there: the comma a space over the line, and over a note
// that is higher than that, and the caesura from the second line, so that
// its strokes cross the top one.
function baseline(kind: Break, { note, stave }: Marked): number {
  const top = stave.getYForLine(0)
  if (kind === 'caesura') return top + SPACE
  return Math.min(top, ...note.getYs()) - SPACE
}

// Draws the breath marks and caesuras of one staff across a system, each
// at the end of its note's time: before the next note of its voice, or the
// barline.
export function drawBreaks(ctx: RenderContext, notes: Marked[]): void {
  for (const marked of notes) {
    const kind = marked.event.breakAfter
    if (!kind) continue
    const sign = new Element('Articulation').setText(SIGNS[kind])
    const x = endOf(marked, notes) - GAP - sign.getWidth()
    ctx.openGroup('break')
    sign.renderText(ctx, x, baseline(kind, marked))
    ctx.closeGroup()
  }
}
