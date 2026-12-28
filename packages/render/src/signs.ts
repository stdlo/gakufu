// What stands over a measure for the road through the piece and for
// changes of speed: the segno and the coda sign over its first barline,
// "rit.", "accel.", and "a tempo" over its first note, and "To Coda",
// "Fine", and the words of a jump before its last barline. The words are
// in italics, as temporary changes of tempo and these directions are
// printed.

import type { MeasureMeta } from '@gakufu/core'
import { Element, type RenderContext, type Stave } from 'vexflow/bravura'
import { SPACE } from './rows.ts'
import { changeWords, endWords } from './signWords.ts'

const SIGNS = { segno: '\uE047', coda: '\uE048' } as const
const GAP = 0.8 * SPACE
// Words end this far before their barline, clear of a final barline's two
// strokes too.
const END_GAP = 1.2 * SPACE

function sign(code: string): Element {
  const glyph = new Element('StaveTempo.glyph')
  glyph.setText(code)
  return glyph
}

function words(text: string): Element {
  const written = new Element('StaveTempo')
  written.setFont(undefined, undefined, undefined, 'italic')
  written.setText(text)
  return written
}

// What a measure draws on the row, from the left and from the right.
function signsOf(meta: MeasureMeta) {
  const change = changeWords(meta)
  const end = endWords(meta)
  return {
    glyphs: (['segno', 'coda'] as const)
      .filter((name) => meta[name])
      .map((name) => ({ name, glyph: sign(SIGNS[name]) })),
    change: change === undefined ? undefined : words(change),
    end: end === '' ? undefined : words(end),
  }
}

// The width a measure needs so that what stands at its start is clear of
// what stands at its end.
export function signsRoom(meta: MeasureMeta): number {
  const { glyphs, change, end } = signsOf(meta)
  const all = [...glyphs.map(({ glyph }) => glyph), change, end]
  return all
    .filter((one) => one !== undefined)
    .reduce((width, one) => width + one.getWidth() + END_GAP, 0)
}

// Draws a measure's signs and words with their baseline on `line` of the
// top staff. `firstNote` is the left edge of the measure's first note.
export function drawSigns(
  ctx: RenderContext,
  stave: Stave,
  meta: MeasureMeta,
  line: number,
  firstNote: number,
): void {
  const { glyphs, change, end } = signsOf(meta)
  const y = stave.getYForLine(line)
  const draw = (group: string, element: Element, x: number) => {
    ctx.openGroup(group)
    element.renderText(ctx, x, y)
    ctx.closeGroup()
  }
  // A sign starts at the barline it is at, clear of the words that end
  // before that barline.
  let x = stave.getX()
  for (const { name, glyph } of glyphs) {
    draw(name, glyph, x)
    x += glyph.getWidth() + GAP
  }
  if (change) {
    draw('tempo-words', change, Math.max(x, firstNote))
  }
  if (end) {
    const right = stave.getX() + stave.getWidth()
    draw('jump', end, right - end.getWidth() - END_GAP)
  }
}
