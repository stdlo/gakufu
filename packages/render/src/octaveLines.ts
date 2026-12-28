// The octave lines of a system: a number and a dashed line that ends in a
// hook toward the staff, over the notes that sound higher than they are
// written and under those that sound lower.

import {
  eventStarts,
  isEarlier,
  OCTAVES_ABOVE_WRITTEN,
  octaveLineSide,
  type OctaveLine,
  type Score,
  type Side,
  type StaffTime,
} from '@gakufu/core'
import { Element, type RenderContext } from 'vexflow/bravura'
import type {
  EventGeometry,
  MeasureGeometry,
  SystemGeometry,
} from './geometry.ts'
import {
  OCTAVE_LINE_HOOK,
  OCTAVE_NUMBER,
  SPACE,
  type StaffRows,
} from './rows.ts'
import { staffSlots, type StaffSlot } from './staff.ts'

// The music font's 8 and 15 for an octave line, at the size at which they
// are as high as the layout has room for.
const NUMBERS = { 1: '\uE510', 2: '\uE514' } as const
const NUMBER_SIZE = 26
// From the number to the start of its line.
const NUMBER_GAP = 0.3 * SPACE
const LINE_WIDTH = 0.11 * SPACE
const DASH = 6 * LINE_WIDTH
// A line ends this far before what follows its last note.
const END_GAP = SPACE
// The shortest line there is after a number.
const SHORTEST = SPACE
// From the left edge of a notehead to its middle.
const HALF_HEAD = 6

function linesOf(score: Score, slot: StaffSlot): OctaveLine[] {
  return score.parts[slot.part]?.staves[slot.staff]?.octaveLines ?? []
}

// Whether a line runs over any of `count` measures from `first` on.
function isOver({ from, to }: OctaveLine, first: number, count: number) {
  const start = { measure: first, tick: 0 }
  const end = { measure: first + count, tick: 0 }
  return isEarlier(from, end) && isEarlier(start, to)
}

// The sides of a staff that an octave line runs along on a system.
export function octaveLineSides(
  score: Score,
  slot: StaffSlot,
  first: number,
  count: number,
): Side[] {
  const sides = linesOf(score, slot)
    .filter((line) => isOver(line, first, count))
    .map(({ kind }) => octaveLineSide(kind))
  return [...new Set(sides)]
}

// A note or rest as it is drawn on a system, with when it starts.
type Drawn = { time: StaffTime; at: EventGeometry; measure: MeasureGeometry }

function drawnOn(
  score: Score,
  slot: StaffSlot,
  k: number,
  geometry: SystemGeometry,
): Drawn[] {
  const measures = score.parts[slot.part]?.staves[slot.staff]?.measures ?? []
  return geometry.measures
    .flatMap((measure) =>
      (measures[measure.measure]?.voices ?? []).flatMap((voice, v) => {
        const starts = eventStarts(voice)
        return voice.events.flatMap((_, e) => {
          const at = measure.staves[k]?.voices[v]?.[e]
          const time = { measure: measure.measure, tick: starts[e] ?? 0 }
          return at ? [{ time, at, measure }] : []
        })
      }),
    )
    .toSorted((a, b) =>
      isEarlier(a.time, b.time) ? -1 : isEarlier(b.time, a.time) ? 1 : 0,
    )
}

// One line's part on a system. It starts at the left edge of its first
// note, with its number, and ends with a hook a space before what follows
// its last note, or before the barline. The number and the hook both reach
// from the line toward the staff: a line over the staff runs from the top
// of its number, and one under it from the foot. Where it comes from the system
// before it starts with the system's notes, with its number again, and where
// it goes on to the next it runs to the end with no hook.
function drawLine(
  ctx: RenderContext,
  line: OctaveLine,
  drawn: Drawn[],
  y: number,
): void {
  const under = drawn.filter(
    ({ time }) => !isEarlier(time, line.from) && isEarlier(time, line.to),
  )
  const [first] = drawn
  const [start] = under
  const end = under.at(-1)
  const last = drawn.at(-1)
  if (!first || !start || !end || !last) return
  const side = octaveLineSide(line.kind)
  const octaves = Math.abs(OCTAVES_ABOVE_WRITTEN[line.kind])
  const number = new Element('StaveTempo.glyph')
  number.setFontSize(NUMBER_SIZE)
  number.setText(octaves === 2 ? NUMBERS[2] : NUMBERS[1])
  const startsHere = !isEarlier(line.from, first.time)
  const after = drawn.find(({ time }) => !isEarlier(time, line.to))
  const nextSystem = { measure: last.measure.measure + 1, tick: 0 }
  const endsHere = !isEarlier(nextSystem, line.to)
  const left = startsHere ? start.at.x - HALF_HEAD : first.measure.noteStart
  const lineLeft = left + number.getWidth() + NUMBER_GAP
  const stop =
    after?.measure === end.measure
      ? after.at.left - END_GAP
      : end.measure.noteEnd - END_GAP
  const right = Math.max(
    endsHere ? stop : last.measure.noteEnd,
    lineLeft + SHORTEST,
  )
  const hook = (side === 'above' ? 1 : -1) * OCTAVE_LINE_HOOK * SPACE
  ctx.openGroup(`octave-line-${line.kind}`)
  number.renderText(ctx, left, side === 'above' ? y + OCTAVE_NUMBER * SPACE : y)
  ctx.save()
  ctx.setLineWidth(LINE_WIDTH)
  ctx.setLineDash([DASH, DASH])
  ctx.beginPath()
  ctx.moveTo(lineLeft, y)
  ctx.lineTo(right, y)
  ctx.stroke()
  ctx.setLineDash([])
  if (endsHere) {
    ctx.beginPath()
    ctx.moveTo(right, y)
    ctx.lineTo(right, y + hook)
    ctx.stroke()
  }
  ctx.restore()
  ctx.closeGroup()
}

// Draws the octave lines of every staff of a system.
export function drawOctaveLines(
  ctx: RenderContext,
  score: Score,
  rows: (StaffRows | undefined)[],
  geometry: SystemGeometry,
): void {
  const start = geometry.measures[0]
  if (!start) return
  staffSlots(score).forEach((slot, k) => {
    const text = rows[k]?.text
    const staff = start.staves[k]
    const lines = linesOf(score, slot).filter((line) =>
      isOver(line, start.measure, geometry.measures.length),
    )
    if (!text || !staff || lines.length === 0) return
    const drawn = drawnOn(score, slot, k, geometry)
    for (const line of lines) {
      const row =
        octaveLineSide(line.kind) === 'above'
          ? text.octaveLineAbove
          : text.octaveLineBelow
      drawLine(ctx, line, drawn, staff.top + row * staff.spacing)
    }
  })
}
