// What is printed over or under a note besides its articulations: a
// keyboard player's finger numbers, a guitarist's plucking fingers, and
// fermatas. They are placed once the notes, beams, and slurs have theirs,
// so each stands clear of them.

import type { Event, Side } from '@gakufu/core'
import {
  Element,
  type BoundingBox,
  type RenderContext,
  type Stave,
  type StaveNote,
} from 'vexflow/bravura'
import {
  FERMATA_HEIGHT,
  FINGER_HEIGHT,
  FINGER_SIZE,
  MARK_GAP,
  marksOn,
  PLUCK_HEIGHT,
  type MarkPlace,
} from './markRoom.ts'
import { SPACE } from './rows.ts'

// The fermata's two characters in the music font.
const FERMATA_ABOVE = '\uE4C0'
const FERMATA_BELOW = '\uE4C1'
// How far a letter such as p hangs under the line it is written on.
const DESCENDER = 0.3 * SPACE

// A drawn note or rest, with its place among the staves and voices.
export type Marked = MarkPlace & {
  event: Event
  note: StaveNote
  stave: Stave
}

type Mark = {
  text: Element
  // From the edge nearer the note to the far one.
  height: number
  // From the nearer edge to the line the text is written on.
  baseline: (side: Side) => number
}

function fingerMark(finger: string): Mark {
  const text = new Element('TextNote.text')
  text.setFontSize(FINGER_SIZE)
  text.setText(finger)
  return {
    text,
    height: FINGER_HEIGHT * SPACE,
    baseline: (side) => (side === 'above' ? 0 : FINGER_HEIGHT * SPACE),
  }
}

function pluckMark(letter: string): Mark {
  const text = new Element('TextNote.text')
  text.setFont(undefined, FINGER_SIZE, undefined, 'italic')
  text.setText(letter)
  return {
    text,
    height: PLUCK_HEIGHT * SPACE,
    baseline: (side) =>
      side === 'above' ? DESCENDER : PLUCK_HEIGHT * SPACE - DESCENDER,
  }
}

// The sign's arc opens toward its note, and the font draws either one
// from the edge that is nearer the note.
function fermataMark(side: Side): Mark {
  const text = new Element('Articulation')
  text.setText(side === 'above' ? FERMATA_ABOVE : FERMATA_BELOW)
  return {
    text,
    height: FERMATA_HEIGHT * SPACE,
    baseline: () => 0,
  }
}

const MARKS = { finger: fingerMark, pluck: pluckMark }

// Where a note's heads and its stem, with its flag or beam, end on a side,
// or the staff's outer line when they are inside it.
function edgeOf({ note, stave }: Marked, side: Side): number {
  const ys = note.getYs().flatMap((y) => [y - SPACE / 2, y + SPACE / 2])
  // A beam slants, so a mark keeps clear of the whole of it.
  const stemmed = note.getBeam()?.getNotes() ?? (note.hasStem() ? [note] : [])
  for (const one of stemmed) {
    const { topY, baseY } = one.getStemExtents()
    ys.push(topY, baseY)
  }
  return side === 'above'
    ? Math.min(stave.getYForLine(0), ...ys)
    : Math.max(stave.getYForLine(4), ...ys)
}

// The signs by a note's heads that a mark may meet: its articulations, and
// the accidentals a wide fermata reaches over.
function signsOf(note: StaveNote): BoundingBox[] {
  return ['Articulation', 'Accidental'].flatMap((kind) =>
    note.getModifiersByType(kind).map((sign) => sign.getBoundingBox()),
  )
}

// Moves a span of `height` that starts at `edge` and goes outward past
// everything in its way that it would lie on.
function clearOf(
  inTheWay: BoundingBox[],
  side: Side,
  edge: number,
  { left, right, height }: { left: number; right: number; height: number },
): number {
  const over = inTheWay.filter(
    (box) => box.getX() < right && box.getX() + box.getW() > left,
  )
  let from = edge
  for (;;) {
    const [near, far] =
      side === 'above' ? [from - height, from] : [from, from + height]
    const hit = over.find(
      (box) =>
        box.getY() < far + MARK_GAP * SPACE &&
        box.getY() + box.getH() > near - MARK_GAP * SPACE,
    )
    if (!hit) return from
    from =
      side === 'above'
        ? hit.getY() - MARK_GAP * SPACE
        : hit.getY() + hit.getH() + MARK_GAP * SPACE
  }
}

function drawSide(
  ctx: RenderContext,
  marked: Marked,
  side: Side,
  slurs: BoundingBox[],
): void {
  const marks = marksOn(marked.event, side, marked)
  if (marks.length === 0) return
  const { note } = marked
  const inTheWay = [...slurs, ...signsOf(note)]
  const x = (note.getNoteHeadBeginX() + note.getNoteHeadEndX()) / 2
  const outward = side === 'above' ? -1 : 1
  let edge = edgeOf(marked, side) + outward * MARK_GAP * SPACE
  for (const { kind, text: written } of marks) {
    const { text, height, baseline } =
      kind === 'fermata' ? fermataMark(side) : MARKS[kind](written)
    const width = text.getWidth()
    const span = { left: x - width / 2, right: x + width / 2, height }
    edge = clearOf(inTheWay, side, edge, span)
    ctx.openGroup(kind)
    text.renderText(ctx, span.left, edge + outward * baseline(side))
    ctx.closeGroup()
    edge += outward * (height + MARK_GAP * SPACE)
  }
}

// Draws the marks of one staff's notes across a system. `slurs` is where
// the slurs of that staff run.
export function drawMarks(
  ctx: RenderContext,
  notes: Marked[],
  slurs: BoundingBox[],
): void {
  for (const marked of notes) {
    drawSide(ctx, marked, 'above', slurs)
    drawSide(ctx, marked, 'below', slurs)
  }
}
