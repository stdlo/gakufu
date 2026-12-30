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
  type StaffTime,
} from '@gakufu/core'
import { Element, type RenderContext } from 'vexflow/bravura'
import type { EventGeometry, MeasureGeometry } from './geometry.ts'
import { SPACE } from './space.ts'
import type { StaffSlot } from './staff.ts'

// The music font's 8 and 15 for an octave line, at the size at which they
// are a space and a half high.
const NUMBERS = { 1: '\uE510', 2: '\uE514' } as const
const NUMBER_SIZE = 26
// How far the number and the hook reach from the line, back toward the staff.
const NUMBER_HEIGHT = 1.5 * SPACE
const HOOK = SPACE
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

// Whether a line runs over any of `count` measures from `first` on.
function isOver({ from, to }: OctaveLine, first: number, count: number) {
  const start = { measure: first, tick: 0 }
  const end = { measure: first + count, tick: 0 }
  return isEarlier(from, end) && isEarlier(start, to)
}

// The octave lines that run along a staff on a system of `count` measures
// from `first` on.
export function octaveLinesOn(
  score: Score,
  slot: StaffSlot,
  first: number,
  count: number,
): OctaveLine[] {
  const lines = score.parts[slot.part]?.staves[slot.staff]?.octaveLines ?? []
  return lines.filter((line) => isOver(line, first, count))
}

// A note or rest as it is drawn on a system, with when it starts. Time a
// second voice leaves unprinted is not drawn, and a line does not end by it.
type Drawn = { time: StaffTime; at: EventGeometry; measure: MeasureGeometry }

// The notes and rests of the staff that is `k` from the top of a system, in
// the order they are played.
export function drawnOn(
  score: Score,
  slot: StaffSlot,
  k: number,
  measures: MeasureGeometry[],
): Drawn[] {
  const written = score.parts[slot.part]?.staves[slot.staff]?.measures ?? []
  return measures
    .flatMap((measure) =>
      (written[measure.measure]?.voices ?? []).flatMap((voice, v) => {
        const starts = eventStarts(voice)
        return voice.events.flatMap(({ hidden }, e) => {
          const at = measure.staves[k]?.voices[v]?.[e]
          const time = { measure: measure.measure, tick: starts[e] ?? 0 }
          return at && !hidden ? [{ time, at, measure }] : []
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
export function drawOctaveLine(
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
  const hook = side === 'above' ? HOOK : -HOOK
  ctx.openGroup(`octave-line-${line.kind}`)
  number.renderText(ctx, left, side === 'above' ? y + NUMBER_HEIGHT : y)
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
