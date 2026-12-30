// The lines that run along the notes of a system: hairpins on the line the
// dynamics are on, and the sustain pedal's line under a piano's lower
// staff. One that leaves or enters the system is drawn to its edge.

import {
  eventStarts,
  MAX_VOICES,
  SPANS,
  type Event,
  type Hairpin,
  type Score,
  type StaffMeasure,
  voiceTicks,
} from '@gakufu/core'
import type { RenderContext } from 'vexflow/bravura'
import type {
  EventGeometry,
  MeasureGeometry,
  SystemGeometry,
} from './geometry.ts'
import type { StaffRows } from './rows.ts'
import { SPACE } from './space.ts'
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

const RUNS = [HAIRPIN, PEDAL]

// What one measure of a staff does to the runs of its voices: for each
// start or end in it, in order, which voice's which run it is and what the
// run is at after it, undefined for an end.
type Turn = { run: number; at: unknown }

// A score is nearly all the same measures from one edit to the next, so
// what a measure does is read from its notes once.
const turnsOf = new WeakMap<StaffMeasure, Turn[]>()

function turnsIn(measure: StaffMeasure): Turn[] {
  const kept = turnsOf.get(measure)
  if (kept) return kept
  const turns: Turn[] = []
  measure.voices.slice(0, MAX_VOICES).forEach(({ events }, voice) => {
    RUNS.forEach(({ start, end }, run) => {
      for (const event of events) {
        if (!event[end] && !event[start]) continue
        const at = event[end] ? undefined : event[start]
        turns.push({ run: voice * RUNS.length + run, at })
      }
    })
  })
  turnsOf.set(measure, turns)
  return turns
}

// The hairpins and the pedals under way where each measure of a score
// starts, as `runningInto` finds them, in one text for each measure in
// turn. The room a system has and what is drawn on it depend on what runs
// into its first measure, which the measures before it decide.
//
// `stavesAt` gives a measure's notes on each of the score's `staves`. It
// is asked for a measure only when the text for the next one is, so a
// score can be followed as far as its measures are settled.
export function* runningAlong(
  staves: number,
  count: number,
  stavesAt: (measure: number) => (StaffMeasure | undefined)[],
): Generator<string, void> {
  // What each run of each voice of each staff is at, or undefined for none.
  const running: unknown[] = Array.from({
    length: staves * MAX_VOICES * RUNS.length,
  })
  let into = running.join()
  for (let index = 0; index < count; index += 1) {
    yield into
    // Most measures change nothing, and then the text is the one before.
    let isChanged = false
    stavesAt(index).forEach((measure, staff) => {
      for (const { run, at } of measure ? turnsIn(measure) : []) {
        running[staff * MAX_VOICES * RUNS.length + run] = at
        isChanged = true
      }
    })
    if (isChanged) into = running.join()
  }
}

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

// An event of one voice as it is drawn on a system, with when it starts and
// ends, in ticks from the start of the system.
type Placed = {
  event: Event
  at: EventGeometry
  measure: MeasureGeometry
  start: number
  end: number
}

// The voices of a staff on a system, each with its events.
function placedIn(
  score: Score,
  slot: StaffSlot,
  k: number,
  geometry: SystemGeometry,
): Placed[][] {
  const measures = measuresOf(score, slot)
  const starts = [0]
  for (const [index, { measure }] of geometry.measures.entries()) {
    const voices = staffSlots(score).flatMap(
      (one) => measuresOf(score, one)[measure]?.voices ?? [],
    )
    const longest = Math.max(...voices.map(voiceTicks))
    starts.push((starts[index] ?? 0) + longest)
  }
  return Array.from({ length: MAX_VOICES }, (_, voice) =>
    geometry.measures.flatMap((measure, index) => {
      const written = measures[measure.measure]?.voices[voice] ?? { events: [] }
      const drawn = measure.staves[k]?.voices[voice] ?? []
      const ticks = eventStarts(written).map(
        (tick) => (starts[index] ?? 0) + tick,
      )
      return written.events.flatMap((event, e) => {
        const at = drawn[e]
        const [start = 0, end = 0] = ticks.slice(e, e + 2)
        return at ? [{ event, at, measure, start, end }] : []
      })
    }),
  )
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

// Where the letters of a dynamic are, from their left to their right.
type Letters = { left: number; right: number }

function lettersOf({ event, at }: Placed): Letters | undefined {
  const { dynamic } = event
  return (
    dynamic && {
      left: at.left,
      right: at.left + dynamic.length * DYNAMIC_LETTER,
    }
  )
}

// The hairpins of one voice, with their middle at `y`. A dynamic of the staff
// that stands inside one parts it: it leads to the dynamic, and goes on from
// it as another. A hairpin whose last note has a dynamic has got there, and
// ends at it.
function drawHairpins(
  ctx: RenderContext,
  placed: Placed[],
  dynamics: Letters[],
  entering: Hairpin | undefined,
  y: number,
): void {
  const [first] = placed
  const last = placed.at(-1)
  if (!first || !last) return
  const draw = ({ kind, from, hasEntered }: OpenHairpin, end?: number) => {
    const right = end ?? last.measure.noteEnd
    const inside = dynamics
      .filter((one) => one.left > from && one.left < right)
      .toSorted((a, b) => a.left - b.left)
    const lefts = [from, ...inside.map((one) => one.right + HAIRPIN_GAP)]
    const rights = [...inside.map((one) => one.left - HAIRPIN_GAP), right]
    lefts.forEach((left, index) => {
      const isFirst = index === 0
      const isLast = index === inside.length
      const to = rights[index] ?? right
      // A piece between two dynamics may have no room, nor may one that comes
      // in from the line before and ends at the dynamic of the first note.
      if ((inside.length > 0 || hasEntered) && to - left < SPACE) return
      const isOpenHere =
        kind === 'crescendo'
          ? isFirst && hasEntered
          : isLast && end === undefined
      const narrow = isOpenHere ? HAIRPIN_CONTINUED / 2 : 0
      const wide = HAIRPIN_OPENING / 2
      const [near, far] = kind === 'crescendo' ? [narrow, wide] : [wide, narrow]
      const until = Math.max(to, left + SPACE)
      stroke(ctx, 'hairpin', [
        [left, y - near, until, y - far],
        [left, y + near, until, y + far],
      ])
    })
  }
  let open: OpenHairpin | undefined = entering && {
    kind: entering,
    from: first.measure.noteStart,
    hasEntered: true,
  }
  placed.forEach((one, index) => {
    const { event, at } = one
    const letters = lettersOf(one)
    if (event.hairpinStart) {
      // A hairpin that leads from a dynamic starts after its letters.
      open = {
        kind: event.hairpinStart,
        from: letters ? letters.right + HAIRPIN_GAP : at.left,
        hasEntered: false,
      }
    }
    if (event.hairpinEnd && open) {
      const isLedTo = letters && !event.hairpinStart
      draw(
        open,
        isLedTo
          ? letters.left - HAIRPIN_GAP
          : endOf(placed, index, HAIRPIN_GAP),
      )
      open = undefined
    }
  })
  if (open) draw(open)
}

// The pedal from where it goes down to where it lifts, on one system: when,
// and where on the page. One that goes down on an earlier system or lifts on
// a later one has no such end here.
type DrawnPedal = {
  down: { time: number; left: number; x: number } | undefined
  up: { time: number; x: number } | undefined
}

function pedalsOf(placed: Placed[], isEntering: boolean): DrawnPedal[] {
  const pedals: DrawnPedal[] = []
  let open: DrawnPedal | undefined = isEntering
    ? { down: undefined, up: undefined }
    : undefined
  placed.forEach(({ event, at, start, end }, index) => {
    if (event.pedalStart) {
      open ??= {
        down: { time: start, left: at.left, x: at.x },
        up: undefined,
      }
    }
    if (!event.pedalEnd || !open) return
    pedals.push({ ...open, up: { time: end, x: endOf(placed, index, 0) } })
    open = undefined
  })
  return open ? [...pedals, open] : pedals
}

// A part's pedals, which a file may have on any of its voices, as the one
// pedal that it has: those down at the same time are one.
function asOnePedal(pedals: DrawnPedal[]): DrawnPedal[] {
  const joined: DrawnPedal[] = []
  const downAt = ({ down }: DrawnPedal) => down?.time ?? -Infinity
  const upAt = ({ up }: DrawnPedal) => up?.time ?? Infinity
  for (const pedal of pedals.toSorted((a, b) => downAt(a) - downAt(b))) {
    const last = joined.at(-1)
    if (!last || downAt(pedal) >= upAt(last)) joined.push({ ...pedal })
    else if (upAt(pedal) > upAt(last)) last.up = pedal.up
  }
  return joined
}

// The line of a part's pedal, at `y`. It starts and ends with a hook up, and
// where the foot lifts and goes down again at one note it has a notch.
function drawPedal(
  ctx: RenderContext,
  pedals: DrawnPedal[],
  { from, to }: { from: number; to: number },
  y: number,
): void {
  let line: number[] = []
  pedals.forEach(({ down, up }, index) => {
    const before = pedals[index - 1]?.up
    if (!down) {
      line = [from, y]
    } else if (before?.time === down.time) {
      const { x } = down
      line.push(x - PEDAL_NOTCH, y, x, y - PEDAL_HOOK, x + PEDAL_NOTCH, y)
    } else {
      line = [down.left, y - PEDAL_HOOK, down.left, y]
    }
    if (!up) {
      stroke(ctx, 'pedal', [[...line, to, y]])
    } else if (pedals[index + 1]?.down?.time !== up.time) {
      stroke(ctx, 'pedal', [[...line, up.x, y, up.x, y - PEDAL_HOOK]])
    }
  })
}

// Draws the hairpins and pedal lines of every staff of a system.
export function drawSpans(
  ctx: RenderContext,
  score: Score,
  rows: (StaffRows | undefined)[],
  geometry: SystemGeometry,
): void {
  const start = geometry.measures[0]
  const last = geometry.measures.at(-1)
  if (!start || !last) return
  const first = start.measure
  const slots = staffSlots(score)
  const lineY = (k: number, line: number) => {
    const staff = start.staves[k]
    return staff ? staff.top + line * staff.spacing : 0
  }
  const staves = slots.map((slot, k) => placedIn(score, slot, k, geometry))
  slots.forEach((slot, k) => {
    const text = rows[k]?.text
    const voices = staves[k]
    if (!text || !voices) return
    const dynamics = voices.flat().flatMap((one) => lettersOf(one) ?? [])
    voices.forEach((placed, voice) => {
      drawHairpins(
        ctx,
        placed,
        dynamics,
        runningInto(score, slot, voice, first, HAIRPIN),
        lineY(k, text.dynamics) - SPACE / 2,
      )
    })
  })
  score.parts.forEach((_, part) => {
    const pedals = slots.flatMap((slot, k) =>
      slot.part === part
        ? (staves[k] ?? []).flatMap((placed, voice) =>
            pedalsOf(
              placed,
              runningInto(score, slot, voice, first, PEDAL) === true,
            ),
          )
        : [],
    )
    // The line is under the part's lowest staff, whichever has the marks.
    const lowest = slots.findLastIndex((slot) => slot.part === part)
    const line = rows[lowest]?.text.pedal
    if (line === undefined) return
    drawPedal(
      ctx,
      asOnePedal(pedals),
      { from: start.noteStart, to: last.noteEnd },
      lineY(lowest, line),
    )
  })
}
