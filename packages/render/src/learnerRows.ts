// The learner's rows under a staff, drawn: the names of its notes, and a
// small recorder under each with the holes to cover filled in.

import type { Fingering, Hole } from '@gakufu/theory'
import { Element, type RenderContext } from 'vexflow/bravura'
import { NAME_STEP, type StaffRows } from './rows.ts'
import { SPACE } from './space.ts'
import type { UnderNote } from './underNotes.ts'

const HOLE = 3
const SMALL_HOLE = 2.2
// From the middle of a pair of small holes to the middle of each.
const PAIR_OFFSET = 2.6
const HOLE_GAP = 7.4
// The gap between the left hand's three holes and the right hand's four.
const HAND_GAP = 2.8
const THUMB_X = -5.8
const COLUMN_X = 4
const WIDTH = 17.6
const BELL_Y = 54.5

// Diagrams get smaller where notes stand close, down to the width of a
// notehead. Closer than that, the measure is widened.
const SMALLEST = 0.7
const GAP = 2

const NAME_SIZE = 10

function nameElement(name: string): Element {
  const text = new Element('TextNote.text')
  text.setFontSize(NAME_SIZE)
  text.setText(name)
  return text
}

// The least room across that what stands under a note needs.
export function widthUnder({ names, fingering }: UnderNote): number {
  return Math.max(
    fingering ? WIDTH * SMALLEST + GAP : 0,
    ...names.map((name) => nameElement(name).getWidth() + GAP),
  )
}

// What stands under a drawn note, and the x of the middle of its head.
export type PlacedUnder = { under: UnderNote; x: number }

function drawNames(
  ctx: RenderContext,
  { under, x }: PlacedUnder,
  y: number,
): void {
  if (under.names.length === 0) return
  ctx.openGroup('note-name')
  under.names.forEach((name, line) => {
    const text = nameElement(name)
    const left = x - text.getWidth() / 2
    text.renderText(ctx, left, y + line * NAME_STEP * SPACE)
  })
  ctx.closeGroup()
}

type Circle = { x: number; y: number; radius: number }

function drawHole(ctx: RenderContext, circle: Circle, hole: Hole): void {
  const { x, y, radius } = circle
  if (hole !== 'open') {
    ctx.beginPath()
    if (hole === 'closed') ctx.arc(x, y, radius, 0, 2 * Math.PI, false)
    else ctx.arc(x, y, radius, Math.PI / 2, (3 * Math.PI) / 2, false)
    ctx.fill()
  }
  if (hole !== 'closed') {
    ctx.beginPath()
    ctx.arc(x, y, radius, 0, 2 * Math.PI, false)
    ctx.stroke()
  }
}

// A recorder seen from the front, with the thumb hole beside it, as wide as
// `size` of the full width around `x`.
function drawFingering(
  ctx: RenderContext,
  { thumb, holes, bellClosed }: Fingering,
  x: number,
  top: number,
  size: number,
): void {
  const circle = (dx: number, dy: number, radius: number): Circle => ({
    x: x + dx * size,
    y: top + dy * size,
    radius: radius * size,
  })
  drawHole(ctx, circle(THUMB_X, HOLE, HOLE), thumb)
  holes.forEach((hole, index) => {
    const y = HOLE + HOLE_GAP * index + (index >= 3 ? HAND_GAP : 0)
    if (index < 5) {
      drawHole(ctx, circle(COLUMN_X, y, HOLE), hole)
      return
    }
    // The last two are each a pair, and half is the left one covered.
    const left = circle(COLUMN_X - PAIR_OFFSET, y, SMALL_HOLE)
    const right = circle(COLUMN_X + PAIR_OFFSET, y, SMALL_HOLE)
    drawHole(ctx, left, hole === 'half' ? 'closed' : hole)
    drawHole(ctx, right, hole === 'half' ? 'open' : hole)
  })
  if (bellClosed) {
    ctx.fillRect(
      x + (COLUMN_X - 4) * size,
      top + BELL_Y * size,
      8 * size,
      1.5 * size,
    )
  }
}

// How large diagrams under these places can be without meeting: one size
// for a whole line, as print has it.
function diagramSize(places: number[]): number {
  const sorted = places.toSorted((a, b) => a - b)
  const closest = Math.min(
    ...sorted.slice(1).map((x, index) => x - (sorted[index] ?? 0)),
  )
  return Math.min(1, Math.max(SMALLEST, (closest - GAP) / WIDTH))
}

// Draws the rows of one staff across a system. `top` is the y of the
// staff's top line.
export function drawLearnerRows(
  ctx: RenderContext,
  placed: PlacedUnder[],
  rows: StaffRows,
  top: number,
): void {
  const namesY = top + rows.text.noteNames * SPACE
  for (const place of placed) drawNames(ctx, place, namesY)
  const fingered = placed.filter(({ under }) => under.fingering)
  if (fingered.length === 0) return
  const size = diagramSize(fingered.map(({ x }) => x))
  const y = top + rows.text.fingerings * SPACE
  ctx.save()
  ctx.setLineWidth(0.7)
  for (const { under, x } of fingered) {
    if (under.fingering === 'off the instrument') {
      // A dash: no fingering, and nothing that could be read as one.
      ctx.openGroup('no-fingering')
      ctx.fillRect(x - 4, y + HOLE_GAP * 3, 8, 1)
      ctx.closeGroup()
    } else if (under.fingering) {
      ctx.openGroup('fingering')
      drawFingering(ctx, under.fingering, x, y, size)
      ctx.closeGroup()
    }
  }
  ctx.restore()
}
