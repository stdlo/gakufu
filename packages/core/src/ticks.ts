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

// How many beams, or flags, the stem of a note of each length has.
export const BEAMS: Record<DurationBase, number> = {
  whole: 0,
  half: 0,
  quarter: 0,
  eighth: 1,
  '16th': 2,
  '32nd': 3,
  '64th': 4,
}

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

// Whether two lengths are written alike: a triplet's quarter is not one of
// no tuplet.
export function isSameLength(a: Duration, b: Duration): boolean {
  return (
    a.base === b.base &&
    a.dots === b.dots &&
    a.tuplet?.actual === b.tuplet?.actual &&
    a.tuplet?.normal === b.tuplet?.normal
  )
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

// The plain note values that fill a span outside any measure's beats, such
// as one inside a tuplet, each starting on a multiple of its own length.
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

// The note values, tied together, that a note which fills a span of a
// measure is written in, so that its beats show. One value will do where it
// hides none of them; otherwise the note is cut at the middle of a measure
// with an even number of beats, or else at the next beat, or after the
// longest value that may start where it does.
export function splitNote(
  start: number,
  length: number,
  time: TimeSignature,
): Split {
  const single = NOTE_VALUES.find((value) => durationTicks(value) === length)
  if (single && showsBeats(start, single, time)) {
    return { durations: [{ ...single }], remainder: 0 }
  }
  const end = start + length
  const beat = beatOf(time)
  const beatTicks = durationTicks(beat)
  const middle = middleOf(time)
  const nextBeat = start - (start % beatTicks) + beatTicks
  const cut = [middle, start % beatTicks === 0 ? undefined : nextBeat].find(
    (place) => place !== undefined && start < place && place < end,
  )
  if (cut !== undefined) {
    const before = splitNote(start, cut - start, time)
    if (before.remainder > 0) return before
    const after = splitNote(cut, end - cut, time)
    return {
      durations: [...before.durations, ...after.durations],
      remainder: after.remainder,
    }
  }
  return fillSpan(start, length, longestFirst(beat), (tick, value) => {
    const ticks = durationTicks(value)
    return ticks < beatTicks
      ? (tick % beatTicks) % ticks === 0
      : showsBeats(tick, value, time)
  })
}

const NOTE_VALUES = DURATION_BASES.flatMap((base): NoteValue[] => [
  { base, dots: 1 },
  { base, dots: 0 },
])

// The values a long note is made up of: of a beat or more as the beat is,
// dotted or not, and shorter ones plain.
function longestFirst(beat: NoteValue): NoteValue[] {
  const beatTicks = durationTicks(beat)
  return [
    ...DURATION_BASES.map((base): NoteValue => ({
      base,
      dots: beat.dots,
    })).filter((value) => durationTicks(value) >= beatTicks),
    ...PLAIN_VALUES.filter((value) => durationTicks(value) < beatTicks),
  ]
}

// Where the second half of a measure starts, when that is on a beat.
function middleOf(time: TimeSignature): number | undefined {
  const middle = measureTicks(time) / 2
  return middle % durationTicks(beatOf(time)) === 0 ? middle : undefined
}

// Whether one note of this value from a tick of a measure leaves the beats
// for a reader to see. One that starts the measure may last over its middle,
// and in simple time so may one of half the measure that lies evenly over it,
// as the half note of a quarter, a half, and a quarter does.
function showsBeats(
  start: number,
  value: NoteValue,
  time: TimeSignature,
): boolean {
  const beat = beatOf(time)
  const beatTicks = durationTicks(beat)
  const ticks = durationTicks(value)
  const end = start + ticks
  const middle = middleOf(time)
  const isOverMiddle = middle !== undefined && start < middle && middle < end
  const isEven =
    beat.dots === 0 && ticks === middle && middle - start === ticks / 2
  if (isOverMiddle && start > 0 && !isEven) return false
  const inBeat = start % beatTicks
  // In compound time a beat is hidden by all but whole beats.
  if (beat.dots > 0 && ticks >= beatTicks) {
    return inBeat === 0 && value.dots === 1
  }
  if (ticks < beatTicks && inBeat + ticks > beatTicks) return false
  const plain = durationTicks({ base: value.base, dots: 0 })
  if (value.dots === 0) return inBeat % (plain / 2) === 0
  const isInStep = (tick: number) => tick % (plain * 2) === 0
  return inBeat === 0 || isInStep(inBeat) || isInStep(inBeat + ticks)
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
// note. It can be asked of another time signature than the measure has.
export function measureFullness(
  score: Score,
  ref: MeasureRef,
  time: TimeSignature = measureMetaAt(score, ref.measure).time,
): Exclude<Fullness, 'full'> | undefined {
  const meta = measureMetaAt(score, ref.measure)
  const whole = measureTicks(time)
  const { voices } = staffMeasureAt(score, ref)
  if (voices.some((voice) => voiceFullness(voice, time) === 'over')) {
    return 'over'
  }
  const [first] = voices
  if (!first || voiceFullness(first, time) !== 'under') return undefined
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
