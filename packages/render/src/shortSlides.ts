// The slides of a guitar into a note from no other, and off it to no other:
// each a short line before or after its head or its fret, up to the right
// where the pitch goes up. VexFlow gives room beside a note to the kinds of
// sign it knows, so each is a sign of the kind that stands where it does,
// with a line drawn in place of the sign.

import type { Note, SlideWay } from '@gakufu/core'
import {
  BoundingBox,
  Modifier,
  Stroke,
  StringNumber,
  type StaveNote,
  type TabNote,
} from 'vexflow/bravura'
import { drawLine } from './figures.ts'
import { SPACE } from './rows.ts'

// How long a line is, and how far it rises or falls: about as MuseScore draws
// one.
const LENGTH = 1.1 * SPACE
const RISE = 0.8 * SPACE
// The least there is between a line and what stands beside it.
const GAP = 0.2 * SPACE

function drawBeside(sign: Stroke | StringNumber, way: SlideWay): void {
  const note = sign.checkAttachedNote()
  const position = sign.getPosition()
  const { x, y } = note.getModifierStartXY(position, sign.checkIndex())
  const near = x + sign.getXShift()
  const by = way === 'up' ? RISE : -RISE
  // The end by the note is level with it.
  const line =
    position === Modifier.Position.LEFT
      ? { from: { x: near - LENGTH, y: y + by }, to: { x: near, y } }
      : { from: { x: near, y }, to: { x: near + LENGTH, y: y - by } }
  drawLine(sign.checkContext(), line.from, line.to, false)
  sign.setRendered()
}

// A note's box is stretched to its signs'. A line leaves it as it is.
function boxOnNote(sign: Modifier): BoundingBox {
  const note = sign.checkAttachedNote()
  const y = note.getYs()[sign.checkIndex()]
  return new BoundingBox(note.getAbsoluteX(), y ?? 0, 0, 0)
}

// It stands outside the accidentals before the note.
class SlideBefore extends Stroke {
  private readonly way: SlideWay

  constructor(way: SlideWay) {
    super(Stroke.Type.BRUSH_DOWN, { allVoices: false })
    this.way = way
    this.setWidth(LENGTH)
  }

  override draw(): void {
    drawBeside(this, this.way)
  }

  override getBoundingBox(): BoundingBox {
    return boxOnNote(this)
  }
}

// It stands outside the dots after the note.
class SlideAfter extends StringNumber {
  private readonly way: SlideWay

  constructor(way: SlideWay) {
    super('')
    this.way = way
    this.setPosition(Modifier.Position.RIGHT)
    this.setWidth(LENGTH + GAP)
  }

  override draw(): void {
    drawBeside(this, this.way)
  }

  override getBoundingBox(): BoundingBox {
    return boxOnNote(this)
  }
}

// Adds the short slides of a note to its head or its fret, by its place among
// those of the drawn event.
export function addShortSlides(
  drawn: StaveNote | TabNote,
  { slideIn, slideOut }: Note,
  place: number,
): void {
  if (slideIn) drawn.addModifier(new SlideBefore(slideIn), place)
  if (slideOut) drawn.addModifier(new SlideAfter(slideOut), place)
}
