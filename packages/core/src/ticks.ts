import {
  measureMetaAt,
  staffMeasureAt,
  type Duration,
  type DurationBase,
  type MeasureMeta,
  type MeasureRef,
  type NoteValue,
  type Score,
  type TimeSignature,
  type Tuplet,
  type Voice,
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

// The note value that is one beat: a quarter in 4/4, and in the compound
// times, whose beats divide in three, a dotted one: a dotted quarter in
// 6/8.
export function beatOf(time: TimeSignature): NoteValue {
  const plain = Math.log2(time.beatType)
  const isCompound = time.beats > 3 && time.beats % 3 === 0
  const dotted = isCompound ? DURATION_BASES[plain - 1] : undefined
  return dotted
    ? { base: dotted, dots: 1 }
    : { base: DURATION_BASES[plain] ?? 'whole', dots: 0 }
}

// How many quarter notes a note value lasts.
export function quartersIn(value: NoteValue): number {
  return durationTicks(value) / TICKS_PER_QUARTER
}

// The note a measure's tempo is counted in, whether it sets one or not.
export function tempoBeatOf(meta: MeasureMeta): NoteValue {
  return meta.tempoBeat ?? beatOf(meta.time)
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

// Note values that fill a span, and the ticks left over that none of them
// fits (in a span cut inside a tuplet).
type Split = { durations: Duration[]; remainder: number }

// Fills a span with the first of these values, listed longest first, that
// is no longer than what is left and may start where it would.
function fillSpan(
  start: number,
  length: number,
  values: NoteValue[],
  mayStart: (tick: number, value: NoteValue) => boolean,
): Split {
  const durations: Duration[] = []
  let tick = start
  let left = length
  for (;;) {
    const value = values.find(
      (candidate) =>
        durationTicks(candidate) <= left && mayStart(tick, candidate),
    )
    if (!value) return { durations, remainder: left }
    durations.push({ ...value })
    tick += durationTicks(value)
    left -= durationTicks(value)
  }
}

const PLAIN_VALUES = DURATION_BASES.map((base): NoteValue => ({
  base,
  dots: 0,
}))

// The plain note values that fill a span, each starting on a multiple of
// its own length, as tied notes are written: a span from beat 2 to the
// end of a 4/4 measure is a quarter and then a half.
export function splitSpan(start: number, length: number): Split {
  return fillSpan(
    start,
    length,
    PLAIN_VALUES,
    (tick, value) => tick % durationTicks(value) === 0,
  )
}

// The rests that fill a span of a measure so that its beats show. A rest
// of a beat or more starts on a beat, and is one that divides the measure
// evenly: a half rest in 4/4 but never in 3/4. A shorter one stays inside
// its beat and starts on a multiple of its own length there, so that in
// 6/8 a quarter rest only ever starts a beat.
export function splitRest(
  start: number,
  length: number,
  time: TimeSignature,
): Split {
  const beat = beatOf(time)
  const beatTicks = durationTicks(beat)
  const whole = measureTicks(time)
  const values = [
    ...DURATION_BASES.map((base): NoteValue => ({
      base,
      dots: beat.dots,
    })).filter(
      (value) =>
        durationTicks(value) >= beatTicks && whole % durationTicks(value) === 0,
    ),
    ...PLAIN_VALUES.filter((value) => durationTicks(value) < beatTicks),
  ]
  return fillSpan(start, length, values, (tick, value) => {
    const ticks = durationTicks(value)
    if (ticks >= beatTicks) return tick % ticks === 0
    const inBeat = tick % beatTicks
    return inBeat % ticks === 0 && inBeat + ticks <= beatTicks
  })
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

// How long the pickup lasts that a measure is shortened by: one in the
// next measure, or for the last measure, one the score starts with. None
// lasts no time.
export function pickupAfter(score: Score, measure: number): number {
  const next = (measure + 1) % score.measures.length
  if (next === measure || !score.measures[next]?.pickup) return 0
  const voices = score.parts.flatMap((part) =>
    part.staves.flatMap((staff) => staff.measures[next]?.voices ?? []),
  )
  return Math.max(0, ...voices.map(voiceTicks))
}

// Whether a staff's measure has a voice that is too long for its time
// signature, or a first voice that is too short. A pickup may be short, and
// so may the measure that makes a whole one with it. A voice after the first
// may end before the barline, as print lets a second voice end with its last
// note.
export function measureFullness(
  score: Score,
  ref: MeasureRef,
): Exclude<Fullness, 'full'> | undefined {
  const meta = measureMetaAt(score, ref.measure)
  const whole = measureTicks(meta.time)
  const { voices } = staffMeasureAt(score, ref)
  if (voices.some((voice) => voiceFullness(voice, meta.time) === 'over')) {
    return 'over'
  }
  const [first] = voices
  if (!first || voiceFullness(first, meta.time) !== 'under') return undefined
  const isShortened =
    meta.pickup || voiceTicks(first) + pickupAfter(score, ref.measure) === whole
  return isShortened ? undefined : 'under'
}

// The measures that don't add up to their time signature on some staff:
// the surest sign of a mistake after an import.
export function unevenMeasures(score: Score): number[] {
  return score.measures.flatMap((_, measure) => {
    const isUneven = score.parts.some(({ staves }, part) =>
      staves.some(
        (_staff, staff) =>
          measureFullness(score, { part, staff, measure }) !== undefined,
      ),
    )
    return isUneven ? [measure] : []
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
