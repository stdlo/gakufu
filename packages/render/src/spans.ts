// The lines that run along the notes of a system: hairpins on the line the
// dynamics are on, and the sustain pedal's line under a piano's lower
// staff. One that leaves or enters the system is drawn to its edge.

import {
  MAX_VOICES,
  SPANS,
  type Event,
  type Hairpin,
  type Score,
} from '@gakufu/core'
import type { RenderContext } from 'vexflow/bravura'
import type {
  EventGeometry,
  MeasureGeometry,
  SystemGeometry,
} from './geometry.ts'
import { SPACE, type StaffRows } from './rows.ts'
import { measuresOf, partOf, staffSlots, type StaffSlot } from './staff.ts'

const LINE_WIDTH = 0.12 * SPACE
// How far a hairpin opens, and how far it is open already where it goes on
// from the line before, or still open where it goes on to the next.
const HAIRPIN_OPENING = 1.15 * SPACE
const HAIRPIN_CONTINUED = 0.5 * SPACE
// A hairpin keeps this far from the dynamic it leads from and the note it
// leads to.
const HAIRPIN_GAP = 0.5 * SPACE
const DYNAMIC_LETTER = 1.4 * SPACE
// The pedal line's hooks, and half the width of the notch where the foot
// lifts and goes down again.
const PEDAL_HOOK = SPACE
const PEDAL_NOTCH = 0.5 * SPACE

type Run = (typeof SPANS)[number]

// What a run that started before measure `first` and has not ended says at
// its start, or undefined when there is none.
function runningInto<Start extends Run['start']>(
  score: Score,
  slot: StaffSlot,
  voice: number,
  first: number,
  { start, end }: { start: Start; end: Run['end'] },
): Event[Start] | undefined {
  const measures = measuresOf(score, slot)
  for (let measure = first - 1; measure >= 0; measure -= 1) {
    const events = measures[measure]?.voices[voice]?.events ?? []
    for (const event of events.toReversed()) {
      if (event[end]) return undefined
      if (event[start]) return event[start]
    }
  }
  return undefined
}

const HAIRPIN = { start: 'hairpinStart', end: 'hairpinEnd' } as const
const PEDAL = { start: 'pedalStart', end: 'pedalEnd' } as const

function hasMark(
  score: Score,
  slot: StaffSlot,
  first: number,
  count: number,
  run: { start: Run['start']; end: Run['end'] },
): boolean {
  const measures = measuresOf(score, slot).slice(first, first + count)
  const isMarked = measures.some(({ voices }) =>
    voices.some(({ events }) =>
      events.some((event) => event[run.start] || event[run.end]),
    ),
  )
  const voices = Array.from({ length: MAX_VOICES }, (_, voice) => voice)
  return (
    isMarked ||
    voices.some((voice) => runningInto(score, slot, voice, first, run))
  )
}

// Whether a hairpin runs along any of a staff's measures on a system.
export function hasHairpin(
  score: Score,
  slot: StaffSlot,
  first: number,
  count: number,
): boolean {
  return hasMark(score, slot, first, count, HAIRPIN)
}

// Whether the pedal's line is drawn under a staff on a system: under the
// lower staff of a piano, for a pedal marked on either staff.
export function hasPedalUnder(
  score: Score,
  slot: StaffSlot,
  first: number,
  count: number,
): boolean {
  const { staves } = partOf(score, slot)
  if (slot.staff !== staves.length - 1) return false
  return staves.some((_, staff) =>
    hasMark(score, { ...slot, staff }, first, count, PEDAL),
  )
}

// An event of one voice as it is drawn on a system.
type Placed = { event: Event; at: EventGeometry; measure: MeasureGeometry }

function placedIn(
  score: Score,
  slot: StaffSlot,
  k: number,
  voice: number,
  geometry: SystemGeometry,
): Placed[] {
  const measures = measuresOf(score, slot)
  return geometry.measures.flatMap((measure) => {
    const events = measures[measure.measure]?.voices[voice]?.events ?? []
    const drawn = measure.staves[k]?.voices[voice] ?? []
    return events.flatMap((event, index) => {
      const at = drawn[index]
      return at ? [{ event, at, measure }] : []
    })
  })
}

// Where a line that ends on an event stops: short of the next note of its
// measure, or a space before the barline when it is the measure's last,
// since a line that leads to the first note of a measure ends at the
// barline.
function endOf(placed: Placed[], index: number, gap: number): number {
  const last = placed[index]
  const next = placed[index + 1]
  if (!last) return 0
  return next && next.measure === last.measure
    ? next.at.left - gap
    : last.measure.noteEnd - SPACE
}

function stroke(ctx: RenderContext, group: string, lines: number[][]): void {
  ctx.openGroup(group)
  ctx.save()
  ctx.setLineWidth(LINE_WIDTH)
  ctx.beginPath()
  for (const [x = 0, y = 0, ...rest] of lines) {
    ctx.moveTo(x, y)
    for (let index = 0; index < rest.length; index += 2) {
      ctx.lineTo(rest[index] ?? 0, rest[index + 1] ?? 0)
    }
  }
  ctx.stroke()
  ctx.restore()
  ctx.closeGroup()
}

type OpenHairpin = { kind: Hairpin; from: number; hasEntered: boolean }

// The hairpins of one voice, with their middle at `y`.
function drawHairpins(
  ctx: RenderContext,
  placed: Placed[],
  entering: Hairpin | undefined,
  y: number,
): void {
  const [first] = placed
  const last = placed.at(-1)
  if (!first || !last) return
  const draw = ({ kind, from, hasEntered }: OpenHairpin, end?: number) => {
    const to = Math.max(end ?? last.measure.noteEnd, from + SPACE)
    const isLeaving = end === undefined
    const isGrowing = kind === 'crescendo'
    const closed = isGrowing ? hasEntered : isLeaving
    const narrow = closed ? HAIRPIN_CONTINUED / 2 : 0
    const wide = HAIRPIN_OPENING / 2
    const [left, right] = isGrowing ? [narrow, wide] : [wide, narrow]
    stroke(ctx, 'hairpin', [
      [from, y - left, to, y - right],
      [from, y + left, to, y + right],
    ])
  }
  let open: OpenHairpin | undefined = entering && {
    kind: entering,
    from: first.measure.noteStart,
    hasEntered: true,
  }
  placed.forEach(({ event, at }, index) => {
    if (event.hairpinStart) {
      // A hairpin that leads from a dynamic starts after its letters.
      const letters = event.dynamic?.length ?? 0
      const lead = letters > 0 ? letters * DYNAMIC_LETTER + HAIRPIN_GAP : 0
      open = {
        kind: event.hairpinStart,
        from: at.left + lead,
        hasEntered: false,
      }
    }
    if (event.hairpinEnd && open) {
      draw(open, endOf(placed, index, HAIRPIN_GAP))
      open = undefined
    }
  })
  if (open) draw(open)
}

// The pedal's lines of one voice, on the line at `y`. A line starts and
// ends with a hook up, and where the foot lifts and goes down again at one
// note it has a notch.
function drawPedals(
  ctx: RenderContext,
  placed: Placed[],
  isEntering: boolean,
  y: number,
): void {
  const [first] = placed
  const last = placed.at(-1)
  if (!first || !last) return
  let line: number[] | undefined = isEntering
    ? [first.measure.noteStart, y]
    : undefined
  placed.forEach(({ event, at }, index) => {
    if (event.pedalStart) line ??= [at.left, y - PEDAL_HOOK, at.left, y]
    if (!event.pedalEnd || !line) return
    const next = placed[index + 1]
    if (next?.event.pedalStart) {
      const { x } = next.at
      line.push(x - PEDAL_NOTCH, y, x, y - PEDAL_HOOK, x + PEDAL_NOTCH, y)
      return
    }
    const end = endOf(placed, index, 0)
    stroke(ctx, 'pedal', [[...line, end, y, end, y - PEDAL_HOOK]])
    line = undefined
  })
  if (line) stroke(ctx, 'pedal', [[...line, last.measure.noteEnd, y]])
}

// Draws the hairpins and pedal lines of every staff of a system.
export function drawSpans(
  ctx: RenderContext,
  score: Score,
  rows: (StaffRows | undefined)[],
  geometry: SystemGeometry,
): void {
  const first = geometry.measures[0]?.measure ?? 0
  const slots = staffSlots(score)
  const lineY = (k: number, line: number) => {
    const staff = geometry.measures[0]?.staves[k]
    return staff ? staff.top + line * staff.spacing : 0
  }
  slots.forEach((slot, k) => {
    const text = rows[k]?.text
    if (!text) return
    // The pedal of either staff of a piano is drawn under its lower one.
    const lowest = slots.findLastIndex(({ part }) => part === slot.part)
    const pedalLine = rows[lowest]?.text.pedal ?? text.pedal
    for (let voice = 0; voice < MAX_VOICES; voice += 1) {
      const placed = placedIn(score, slot, k, voice, geometry)
      drawHairpins(
        ctx,
        placed,
        runningInto(score, slot, voice, first, HAIRPIN),
        lineY(k, text.dynamics) - SPACE / 2,
      )
      drawPedals(
        ctx,
        placed,
        runningInto(score, slot, voice, first, PEDAL) === true,
        lineY(lowest, pedalLine),
      )
    }
  })
}
