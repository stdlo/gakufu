// One system: a line of measures across every staff of the score, laid
// out, drawn, and measured so clicks and cursors can be placed on it.

import {
  heldSyllables,
  MAX_VOICES,
  type HeldSyllable,
  type Score,
} from '@gakufu/core'
import { TabStave, type RenderContext } from 'vexflow/bravura'
import type { Line } from './breakLines.ts'
import type { Box } from './clearance.ts'
import type { EngravedMeasure } from './engraveMeasure.ts'
import {
  textsOf,
  type MeasureGeometry,
  type SystemGeometry,
} from './geometry.ts'
import { inkOf } from './ink.ts'
import {
  drawBetweenNotes,
  drawNotes,
  lastTabLine,
  layOutSystem,
  NOTE_PADDING,
  putStaves,
  STAVE_HEADROOM,
  TAB_HEADROOM,
  type LaidOutMeasure,
  type StaffLayout,
  type StaffPlace,
  type SystemLayout,
  type SystemMarks,
  type SystemMeasures,
} from './layOut.ts'
import { drawMarks, type DrawnMark } from './marks.ts'
import type { Paper } from './paper.ts'
import { rowsOf } from './rowOrder.ts'
import type { Spacing } from './onsets.ts'
import { stackRows } from './rows.ts'
import { signsRoom } from './signs.ts'
import { BOTTOM_LINE, SPACE } from './space.ts'
import { measuresOf, staffSlots, type StaffSlot } from './staff.ts'
import { drawStrings } from './tablature.ts'
import { connect, signsWidth, tempoRoom, warningStave } from './stave.ts'

const TAB_GAP = 3 * SPACE
const SYSTEM_GAP = 2.5 * SPACE
// The room there is over a staff and under it from its notes' outermost
// heads, and the least there is beyond the outermost ink.
const STAFF_ROOM = 2.5 * SPACE
const INK_ROOM = 0.5 * SPACE

export type SystemPlan = SystemMeasures & {
  staves: StaffPlace[]
  // For each staff, the line of each of its rows, in their order.
  rowLines: number[][]
  // For each staff, the room it takes over its lines and under them.
  rooms: Room[]
  // How the notes of each measure are spaced.
  spacings: Spacing[]
  height: number
  // The width of the warning after its last measure of a new key or time on
  // the next system, or 0 when it has none.
  warningWidth: number
}

// For each voice of a staff, the held syllables that sound on any of these
// measures.
function heldOn(
  score: Score,
  slot: StaffSlot,
  first: number,
  count: number,
): HeldSyllable[][] {
  const measures = measuresOf(score, slot)
  return Array.from({ length: MAX_VOICES }, (_, voice) =>
    heldSyllables(measures, voice).filter(
      ({ from, to }) => from.measure < first + count && to.measure >= first,
    ),
  )
}

// For each staff of a system and each of its voices, the held syllables
// whose lines are on the system. The measures before it and after it decide
// them too, so they are worked out apart from the rest of its plan.
export function heldLines(score: Score, line: Line): HeldSyllable[][][] {
  const { first, count } = line
  return staffSlots(score).map((slot) => {
    const isSung = measuresOf(score, slot)
      .slice(first, first + count)
      .some(({ voices }) =>
        voices.some(({ events }) =>
          events.some(({ lyrics }) => lyrics?.length),
        ),
      )
    return isSung ? heldOn(score, slot, first, count) : []
  })
}

// Draws the marks of a staff's notes, clear of the notes. Gives back where the
// fingers of either hand stand.
function drawMarksOf(ctx: RenderContext, staff: StaffLayout): DrawnMark[] {
  const tuplets = staff.engraved.flatMap((engraved) => engraved.tuplets)
  return drawMarks(ctx, staff.marked, tuplets, staff.noteInk)
}

// The ink of a staff with its notes and what stands by them.
function staffInk(staff: StaffLayout): Box[] {
  const ink = inkOf((ctx) => {
    for (const stave of staff.staves) stave.setContext(ctx).draw()
    drawMarksOf(ctx, staff)
  })
  return [...ink, ...staff.noteInk]
}

// How far what is over a staff's tablature reaches from its top line, when
// that is at 0.
function tabReach({ tab, beside, edges }: StaffLayout): number {
  if (!tab) return 0
  const ink = inkOf((ctx) => {
    for (const voice of tab.voices.flat()) voice.draw(ctx)
    drawStrings(ctx, tab, beside, edges)
  })
  return Math.max(0, ...ink.map(({ y }) => -y))
}

type Room = { above: number; below: number }

// The room a staff takes over its top line and under its bottom one, given
// the ink of all that is drawn with it when its top line is at 0.
function roomOf(staff: StaffLayout, ink: Box[]): Room {
  const bottom = BOTTOM_LINE * SPACE
  const heads = staff.marked.flatMap(({ note }) => note.getYs())
  const highest = Math.min(...ink.map(({ y }) => y))
  const lowest = Math.max(...ink.map(({ y, h }) => y + h))
  return {
    above: Math.max(STAFF_ROOM - Math.min(0, ...heads), INK_ROOM - highest),
    below:
      Math.max(STAFF_ROOM + Math.max(bottom, ...heads), INK_ROOM + lowest) -
      bottom,
  }
}

// Where each staff of a system and its rows go, and how tall the system is, by
// the ink of the system once it is laid out, which comes with it. `engraved`
// has those of its measures that are engraved already and laid out nowhere yet,
// and `kept` those laid out already as they would be. `had` is the room each
// staff takes at least in a line that is kept still.
export function planSystem(
  score: Score,
  written: Score,
  place: Omit<SystemMeasures, 'held'>,
  warningWidth: number,
  marks: SystemMarks,
  engraved: (EngravedMeasure | undefined)[],
  kept: (LaidOutMeasure | undefined)[],
  had: Room[] = [],
): { plan: SystemPlan; layout: SystemLayout } {
  const measures = { ...place, held: heldLines(score, place.line) }
  const layout = layOutSystem(score, written, measures, marks, engraved, kept)
  const staves: StaffPlace[] = []
  const rowLines: number[][] = []
  const rooms: Room[] = []
  let y = 0
  for (const staff of layout.staves) {
    const { lines, ink } = stackRows(
      rowsOf(score, layout, staff),
      staffInk(staff),
    )
    const needed = roomOf(staff, ink)
    const least = had[staff.index] ?? needed
    const above = Math.max(needed.above, least.above)
    const below = Math.max(needed.below, least.below)
    rooms.push({ above, below })
    // VexFlow draws the lines of a staff at whole units and its notes where
    // they are, so a staff and its tablature are put at whole ones.
    const top = Math.ceil(y + above)
    y = top + BOTTOM_LINE * SPACE + below
    const tab = staff.tab && {
      top: Math.ceil(y + Math.max(TAB_GAP, tabReach(staff))),
      strings: staff.tab.neck.tuning.length,
    }
    if (tab) y = lastTabLine(tab) + 2 * SPACE
    staves.push({ top, tab })
    rowLines.push(lines)
  }
  const height = y + SYSTEM_GAP
  const spacings = layout.measures.map(({ measure }) => measure.spacing)
  const plan = {
    ...measures,
    staves,
    rowLines,
    rooms,
    spacings,
    height,
    warningWidth,
  }
  return { plan, layout }
}

// How much wider than they need the notes of a measure are drawn, where the
// line has room.
const EASE = 1.15

// The widths a measure's notes need at least, and how much its clef and
// signatures add in front of them.
export function measureWidth(
  score: Score,
  index: number,
  { formatter, voices }: EngravedMeasure,
  ease = EASE,
): number {
  const meta = score.measures[index]
  if (!meta) return 0
  const notes = formatter.preCalculateMinTotalWidth(voices)
  return Math.max(
    60,
    notes * ease + signsWidth(score, index) + 2 * NOTE_PADDING,
    signsRoom(meta),
    tempoRoom(meta),
  )
}

// The warning at the end of a line, on every staff.
function drawWarnings(
  ctx: RenderContext,
  score: Score,
  plan: SystemPlan,
  x: number,
): void {
  const next = plan.line.first + plan.line.count
  const width = plan.warningWidth
  if (width === 0) return
  ctx.openGroup('warning')
  staffSlots(score).forEach((slot, k) => {
    const { top = 0, tab } = plan.staves[k] ?? {}
    const y = top - STAVE_HEADROOM
    warningStave(score, slot, next, { x, y, width })?.setContext(ctx).draw()
    if (!tab) return
    new TabStave(x, tab.top - TAB_HEADROOM, width, {
      numLines: tab.strings,
      leftBar: false,
      rightBar: false,
    })
      .setContext(ctx)
      .draw()
  })
  ctx.closeGroup()
}

// Adds what is written at the events of a drawn staff to where its notes are.
function addTexts(
  measures: MeasureGeometry[],
  { index, engraved }: StaffLayout,
  fingers: DrawnMark[],
): void {
  measures.forEach(({ measure, staves }, offset) => {
    const own = engraved[offset]
    const texts = staves[index]?.texts
    if (!own || !texts) return
    texts.push(...textsOf(own))
    for (const { marked, note, x, y, w, h } of fingers) {
      if (marked.measure !== measure) continue
      const { voice, index: event } = marked
      texts.push({ kind: 'finger', voice, event, note, box: { x, y, w, h } })
    }
  })
}

// Draws a measure on every staff, with its barlines.
function drawMeasure(
  ctx: RenderContext,
  score: Score,
  { measure, staves }: LaidOutMeasure,
  isSystemStart: boolean,
): void {
  for (const stave of measure.parts.flatMap((part) => part.staves)) {
    stave.setContext(ctx).draw()
  }
  for (const { engraved, tabStave } of staves) {
    drawNotes(ctx, engraved)
    if (tabStave) for (const voice of engraved.tabVoices) voice.draw(ctx)
  }
  connect(ctx, measure.parts, score, measure.index, isSystemStart)
}

// Draws a system of the score as it is fitted to its line, as it is laid out,
// where its plan has its staves. A measure that is on the paper already as it
// is laid out stays there.
export function drawSystem(
  paper: Paper,
  score: Score,
  plan: SystemPlan,
  laidOut: SystemLayout,
): SystemGeometry {
  const layout = putStaves(laidOut, plan.staves)
  const drawAlong = (ctx: RenderContext) => {
    for (const staff of layout.staves) {
      const { index, tab, beside, edges } = staff
      drawBetweenNotes(ctx, staff)
      const fingers = drawMarksOf(ctx, staff)
      rowsOf(score, layout, staff).forEach((row, at) => {
        row.draw(ctx, plan.rowLines[index]?.[at] ?? 0)
      })
      if (tab) drawStrings(ctx, tab, beside, edges)
      addTexts(layout.geometry, staff, fingers)
    }
    for (const { tie } of layout.tiesAcross) tie.setContext(ctx).draw()
    const right = layout.measures.at(-1)?.measure.right ?? 0
    drawWarnings(ctx, score, plan, right)
  }
  paper.show([
    ...layout.measures.map((measure, offset) => ({
      of: measure,
      draw: (ctx: RenderContext) =>
        drawMeasure(ctx, score, measure, offset === 0),
    })),
    { of: layout, draw: drawAlong },
  ])
  return { height: plan.height, measures: layout.geometry }
}
