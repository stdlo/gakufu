import type {
  Duration,
  DurationBase,
  Score,
  TimeSignature,
  Tuplet,
  Voice,
} from './model.ts'

// Rhythm is counted in whole ticks, never in fractions. 6,720 a quarter
// note keeps a double-dotted 64th whole, inside a triplet, quintuplet, or
// septuplet too.
export const TICKS_PER_QUARTER = 6720

const BASE_TICKS: Record<DurationBase, number> = {
  whole: TICKS_PER_QUARTER * 4,
  half: TICKS_PER_QUARTER * 2,
  quarter: TICKS_PER_QUARTER,
  eighth: TICKS_PER_QUARTER / 2,
  '16th': TICKS_PER_QUARTER / 4,
  '32nd': TICKS_PER_QUARTER / 8,
  '64th': TICKS_PER_QUARTER / 16,
}

// Longest first, which the splitting below relies on.
export const DURATION_BASES: DurationBase[] = [
  'whole',
  'half',
  'quarter',
  'eighth',
  '16th',
  '32nd',
  '64th',
]

// Whether every note value in this tuplet lasts a whole number of ticks.
export function isSupportedTuplet(tuplet: Tuplet): boolean {
  return (
    Number.isInteger(tuplet.actual) &&
    Number.isInteger(tuplet.normal) &&
    tuplet.actual > 0 &&
    tuplet.normal > 0 &&
    (dottedTicks('64th', 2) * tuplet.normal) % tuplet.actual === 0
  )
}

function dottedTicks(base: DurationBase, dots: 0 | 1 | 2): number {
  const ticks = BASE_TICKS[base]
  if (dots === 0) return ticks
  if (dots === 1) return ticks + ticks / 2
  return ticks + ticks / 2 + ticks / 4
}

export function durationTicks(duration: Duration): number {
  const ticks = dottedTicks(duration.base, duration.dots)
  if (!duration.tuplet) return ticks
  if (!isSupportedTuplet(duration.tuplet)) {
    throw new RangeError(
      `A ${duration.tuplet.actual}:${duration.tuplet.normal} tuplet ` +
        'does not divide into whole ticks',
    )
  }
  return (ticks * duration.tuplet.normal) / duration.tuplet.actual
}

export function measureTicks(time: TimeSignature): number {
  return (time.beats * TICKS_PER_QUARTER * 4) / time.beatType
}

export function voiceTicks(voice: Voice): number {
  let total = 0
  for (const event of voice.events) total += durationTicks(event.duration)
  return total
}

// The tick at which each event of a voice starts, and after the last one
// the tick at which the voice ends.
export function eventStarts(voice: Voice): number[] {
  const starts = [0]
  let tick = 0
  for (const event of voice.events) {
    tick += durationTicks(event.duration)
    starts.push(tick)
  }
  return starts
}

// The plain note values that fill a span, each starting on a multiple of
// its own length, as rests and tied notes are written: a span from beat 2
// to the end of a 4/4 measure is a quarter and then a half. Ticks left
// over that no note value fits (a span cut inside a tuplet) are returned
// as `remainder`.
export function splitSpan(
  start: number,
  length: number,
): { durations: Duration[]; remainder: number } {
  const durations: Duration[] = []
  let tick = start
  let left = length
  for (;;) {
    const base = DURATION_BASES.find(
      (candidate) =>
        BASE_TICKS[candidate] <= left && tick % BASE_TICKS[candidate] === 0,
    )
    if (!base) return { durations, remainder: left }
    durations.push({ base, dots: 0 })
    tick += BASE_TICKS[base]
    left -= BASE_TICKS[base]
  }
}

export type Fullness = 'full' | 'under' | 'over'

// A voice with no events at all is unused, and counts as full.
export function voiceFullness(voice: Voice, time: TimeSignature): Fullness {
  if (voice.events.length === 0) return 'full'
  const ticks = voiceTicks(voice)
  const whole = measureTicks(time)
  if (ticks === whole) return 'full'
  return ticks < whole ? 'under' : 'over'
}

// The measures in which some voice doesn't add up to the time signature:
// the surest sign of a mistake after an import. A pickup may be short.
export function unevenMeasures(score: Score): number[] {
  return score.measures.flatMap((meta, index) => {
    const uneven = score.parts.some((part) =>
      part.staves.some((staff) =>
        (staff.measures[index]?.voices ?? []).some((voice) => {
          const fullness = voiceFullness(voice, meta.time)
          return fullness === 'over' || (fullness === 'under' && !meta.pickup)
        }),
      ),
    )
    return uneven ? [index] : []
  })
}

// The tuplet groups among some events, as index ranges: each run of
// events in one tuplet, closed as soon as it adds up to a whole number of
// its plain note values. A run that ends before it adds up is a group
// too, an incomplete one.
export function tupletGroups(
  events: { duration: Duration }[],
): { from: number; to: number; tuplet: Tuplet; complete: boolean }[] {
  const groups: ReturnType<typeof tupletGroups> = []
  let open:
    | { from: number; tuplet: Tuplet; ticks: number; smallest: number }
    | undefined
  const close = (to: number, complete: boolean) => {
    if (open)
      groups.push({ from: open.from, to, tuplet: open.tuplet, complete })
    open = undefined
  }
  events.forEach((event, index) => {
    const tuplet = event.duration.tuplet
    const same =
      tuplet?.actual === open?.tuplet.actual &&
      tuplet?.normal === open?.tuplet.normal
    if (open && !same) close(index, false)
    if (!tuplet) return
    const plain = BASE_TICKS[event.duration.base]
    open ??= { from: index, tuplet, ticks: 0, smallest: plain }
    open.ticks += durationTicks(event.duration)
    open.smallest = Math.min(open.smallest, plain)
    if (open.ticks % (tuplet.normal * open.smallest) === 0) {
      close(index + 1, true)
    }
  })
  close(events.length, false)
  return groups
}
