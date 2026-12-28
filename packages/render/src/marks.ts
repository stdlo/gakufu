// What is printed over or under a note besides its articulations: a
// keyboard player's finger numbers, a guitarist's plucking fingers, tuplets,
// and fermatas. They are placed once the notes, beams, slurs, and ties have
// theirs, so each stands clear of them.

import { SIDES, type Event, type Side } from '@gakufu/core'
import {
  Element,
  type RenderContext,
  type Stave,
  type StaveNote,
} from 'vexflow/bravura'
import { clearOf, type Box } from './clearance.ts'
import {
  FERMATA_HEIGHT,
  FINGER_HEIGHT,
  FINGER_SIZE,
  MARK_GAP,
  marksOn,
  PLUCK_HEIGHT,
  type MarkKind,
  type MarkPlace,
} from './markRoom.ts'
import { SPACE } from './rows.ts'
import type { StaffTuplet } from './tuplets.ts'

// The fermata's two characters in the music font.
const FERMATA_ABOVE = '\uE4C0'
const FERMATA_BELOW = '\uE4C1'
// How far a letter such as p hangs under the line it is written on.
const DESCENDER = 0.3 * SPACE
// Which way on the page is out from the staff.
const OUTWARD: Record<Side, number> = { above: -1, below: 1 }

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

// A note's heads and its stem, which a fermata over the next note may reach.
function shapeOf(note: StaveNote): Box[] {
  if (note.isRest()) return []
  const left = note.getNoteHeadBeginX()
  const heads = note.getYs().map((y) => ({
    x: left,
    y: y - SPACE / 2,
    w: note.getNoteHeadEndX() - left,
    h: SPACE,
  }))
  if (!note.hasStem()) return heads
  const { topY, baseY } = note.getStemExtents()
  const stem = {
    x: note.getStemX(),
    y: Math.min(topY, baseY),
    w: 0,
    h: Math.abs(topY - baseY),
  }
  return [...heads, stem]
}

// The signs by a note's heads that a mark may meet: its articulations, and
// the accidentals a wide fermata reaches over.
function signsOf(note: StaveNote): Box[] {
  return ['Articulation', 'Accidental'].flatMap((kind) =>
    note.getModifiersByType(kind).map((sign) => sign.getBoundingBox()),
  )
}

// The marks on one side of a note, and where the next of them starts.
type Stack = {
  marked: Marked
  side: Side
  marks: ReturnType<typeof marksOn>
  edge: number
}

function stacksOf(marked: Marked): Stack[] {
  return SIDES.map((side) => ({
    marked,
    side,
    marks: marksOn(marked.event, side, marked),
    edge: edgeOf(marked, side) + OUTWARD[side] * MARK_GAP * SPACE,
  })).filter(({ marks }) => marks.length > 0)
}

// Draws the marks of these kinds in a stack, from the nearest to its note
// outward, and gives back where they stand.
function drawStack(
  ctx: RenderContext,
  stack: Stack,
  kinds: MarkKind[],
  inTheWay: Box[],
): Box[] {
  const { marked, side, marks } = stack
  const { note } = marked
  const x = (note.getNoteHeadBeginX() + note.getNoteHeadEndX()) / 2
  return marks
    .filter(({ kind }) => kinds.includes(kind))
    .map(({ kind, text: written }) => {
      const { text, height, baseline } =
        kind === 'fermata' ? fermataMark(side) : MARKS[kind](written)
      const width = text.getWidth()
      const left = x - width / 2
      const span = { left, right: left + width, height }
      const from = clearOf(inTheWay, side, stack.edge, span)
      ctx.openGroup(kind)
      text.renderText(ctx, left, from + OUTWARD[side] * baseline(side))
      ctx.closeGroup()
      const to = from + OUTWARD[side] * height
      stack.edge = to + OUTWARD[side] * MARK_GAP * SPACE
      return { x: left, y: Math.min(from, to), w: width, h: height }
    })
}

// Moves a tuplet's number and bracket out past the fingers of its notes. It
// keeps clear of them from its first note to its last, though a number alone
// is narrower, so it never stands in line with them to be read as one.
function clearFingers(
  tuplet: StaffTuplet,
  fingers: Box[],
  inTheWay: Box[],
): void {
  const side = tuplet.getSide()
  const { x, y, w, h } = tuplet.getBoundingBox()
  const notes = tuplet.getNotes()
  const span = {
    left: Math.min(x, ...notes.map((note) => note.getTieLeftX())),
    right: Math.max(x + w, ...notes.map((note) => note.getTieRightX())),
    height: h,
  }
  const edge = side === 'above' ? y + h : y
  if (clearOf(fingers, side, edge, span) === edge) return
  tuplet.moveBy(clearOf([...fingers, ...inTheWay], side, edge, span) - edge)
}

// Draws the tuplets of one staff's notes across a system, and the notes'
// marks. A finger belongs to its note and stands next to it, a tuplet's number
// and bracket go around the fingers, and a fermata is outside them all.
// `curves` is where the slurs and ties by the staff run.
export function drawMarks(
  ctx: RenderContext,
  notes: Marked[],
  tuplets: StaffTuplet[],
  curves: Box[],
): void {
  const stacks = notes.flatMap(stacksOf)
  const inTheWay = [...curves, ...notes.flatMap(({ note }) => signsOf(note))]
  const fingers = stacks.flatMap((stack) =>
    drawStack(ctx, stack, ['finger', 'pluck'], inTheWay),
  )
  for (const tuplet of tuplets) {
    clearFingers(tuplet, fingers, inTheWay)
    tuplet.setContext(ctx).draw()
  }
  const around = tuplets.map((tuplet) => tuplet.getBoundingBox())
  const shapes = notes.flatMap(({ note }) => shapeOf(note))
  inTheWay.push(...fingers, ...around, ...shapes)
  for (const stack of stacks) {
    // Fermatas on short notes in a row are wider than the notes are apart.
    inTheWay.push(...drawStack(ctx, stack, ['fermata'], inTheWay))
  }
}
