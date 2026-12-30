// The octave lines of a system: a number and a dashed line that ends in a
// hook toward the staff, over the notes that sound higher than they are
// written and under those that sound lower.

import {
  handOf,
  eventStarts,
  isEarlier,
  OCTAVES_ABOVE_WRITTEN,
  octaveLineSide,
  type Event,
  type OctaveLine,
  type Score,
  type StaffMeasure,
  type StaffTime,
} from '@gakufu/core'
import { Element, type RenderContext } from 'vexflow/bravura'
import { accidentalsOf } from './accidentals.ts'
import type {
  EventGeometry,
  MeasureGeometry,
  SystemGeometry,
} from './geometry.ts'
import { curvesReach, marksReach, tupletsReach } from './markRoom.ts'
import {
  OCTAVE_LINE_HOOK,
  OCTAVE_NUMBER,
  octaveLineReach,
  SPACE,
  type OctaveLineRow,
  type StaffRows,
} from './rows.ts'
import { measuresOf, partOf, staffSlots, type StaffSlot } from './staff.ts'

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

// A measure with a rest for every note that does not start under a line,
// so that what is worked out from it is of the line's own notes.
function underLine(
  measure: StaffMeasure,
  { from, to }: OctaveLine,
  index: number,
): StaffMeasure {
  return {
    ...measure,
    voices: measure.voices.map((voice) => {
      const starts = eventStarts(voice)
      return {
        events: voice.events.map((event, at) => {
          const time = { measure: index, tick: starts[at] ?? 0 }
          return !isEarlier(time, from) && isEarlier(time, to)
            ? event
            : { duration: event.duration, notes: [] }
        }),
      }
    }),
  }
}

// The octave lines that run along a staff on a system of `count` measures
// from `first` on, each as far out as the notes under it there put it:
// clear of their stems, beams, slurs, marks, and tuplets, and no farther
// for what stands elsewhere on the system.
export function octaveLineRows(
  score: Score,
  slot: StaffSlot,
  first: number,
  count: number,
): OctaveLineRow[] {
  const part = partOf(score, slot)
  const hand = handOf(part, slot.staff)
  const at = { instrument: part.instrument, hand }
  const lines = linesOf(score, slot).filter((line) =>
    isOver(line, first, count),
  )
  if (lines.length === 0) return []
  const metas = score.measures.slice(first, first + count)
  const measures = measuresOf(score, slot).slice(first, first + count)
  // A sign before a head reaches farther than the head, and which heads
  // have one is known here, so the line is no farther out for those that
  // have none.
  const signed = new Set<Event>()
  measures.forEach((measure, index) => {
    const meta = metas[index]
    if (!meta) return
    const shown = accidentalsOf(score, slot, first + index, meta.key).notes
    measure.voices.forEach(({ events }, voice) => {
      events.forEach((event, at) => {
        if (shown[voice]?.[at]?.includes(true)) {
          signed.add(event)
        }
      })
    })
  })
  return lines.map((line) => {
    const side = octaveLineSide(line.kind)
    const under = measures.map((measure, index) =>
      underLine(measure, line, first + index),
    )
    const shapes = Math.max(
      marksReach(under, metas, at, signed)[side],
      tupletsReach(under, metas, at, signed)[side],
      curvesReach(under, metas, at, signed)[side],
    )
    return { line, reach: octaveLineReach(under, metas, side, shapes) }
  })
}

// A note or rest as it is drawn on a system, with when it starts. Time a
// second voice leaves unprinted is not drawn, and a line does not end by it.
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
    const lines = rows[k]?.octaveLines ?? []
    const staff = start.staves[k]
    if (!staff || lines.length === 0) return
    const drawn = drawnOn(score, slot, k, geometry)
    for (const { line, reach } of lines) {
      const row = octaveLineSide(line.kind) === 'above' ? -reach : 4 + reach
      drawLine(ctx, line, drawn, staff.top + row * staff.spacing)
    }
  })
}
