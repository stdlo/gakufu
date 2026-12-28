// The measures a take is played over, and its click. Places are in the
// model's ticks, counted from the start of the take's first measure.

import { measureMetaAt, type Score } from '../model.ts'
import { barAt, type Bar } from '../midi/bars.ts'
import {
  beatOf,
  durationTicks,
  measureTicks,
  TICKS_PER_QUARTER,
  voiceTicks,
} from '../ticks.ts'

// How many ticks pass in a second at a tempo in quarter notes a minute.
export function ticksPerSecond(tempo: number): number {
  return (tempo * TICKS_PER_QUARTER) / 60
}

// How long a measure of the score lasts: what its time signature says, or
// for a pickup, as long as its notes.
function measureLength(score: Score, measure: number): number {
  const meta = measureMetaAt(score, measure)
  const whole = measureTicks(meta.time)
  if (!meta.pickup) return whole
  const voices = score.parts.flatMap((part) =>
    part.staves.flatMap((staff) => staff.measures[measure]?.voices ?? []),
  )
  const pickup = Math.max(0, ...voices.map(voiceTicks))
  return pickup > 0 ? pickup : whole
}

// The score's measures from `first` on, up to a tick. Past the last of
// them, more follow in its time.
export function takeBars(score: Score, first: number, end: number): Bar[] {
  const last = score.measures.length - 1
  const bars: Bar[] = []
  let start = 0
  for (let measure = first; start < end || bars.length === 0; measure += 1) {
    const { time } = measureMetaAt(score, Math.min(measure, last))
    const length =
      measure <= last ? measureLength(score, measure) : measureTicks(time)
    bars.push({ start, end: start + length, time })
    start += length
  }
  return bars
}

// Which of a take's measures a tick is in, counted from its first, and how
// far into it.
export function takePlace(
  bars: Bar[],
  tick: number,
): { measure: number; tick: number } {
  const measure = barAt(bars, tick)
  return { measure, tick: tick - (bars[measure]?.start ?? 0) }
}

type Beat = { tick: number; isDownbeat: boolean }

// The beats of one measure. They are counted back from its end, so the
// beats of a pickup fall where the beats of a whole measure would.
function beatsIn({ start, end, time }: Bar): Beat[] {
  const beat = durationTicks(beatOf(time))
  const isWhole = end - start === measureTicks(time)
  const beats: Beat[] = []
  for (let tick = end - beat; tick >= start; tick -= beat) {
    beats.unshift({ tick, isDownbeat: isWhole && tick === start })
  }
  return beats
}

// A click, in seconds from the first downbeat of a take. What is counted
// in comes before it, at times below zero.
export type ClickBeat = { time: number; isDownbeat: boolean }

export type TakeClick = {
  // When the count starts, which is when its first click sounds.
  start: number
  // The clicks from one time up to, but not at, another.
  between: (from: number, to: number) => ClickBeat[]
}

// The click of a take from a measure of a score on, after a count in its
// time. A pickup is played on the last beats of a measure, so the count
// leads up to it: a pickup of one beat in four-four is counted "one, two,
// three" and played on four. When that would leave less than half a
// measure to count, a whole one more is.
export function takeClick(
  score: Score,
  first: number,
  { tempo, countIn }: { tempo: number; countIn: number },
): TakeClick {
  const perSecond = ticksPerSecond(tempo)
  const [opening] = takeBars(score, first, 0)
  if (!opening) return { start: 0, between: () => [] }
  const { end, time } = opening
  const whole = measureTicks(time)
  const isPickup = end < whole
  const most = isPickup && whole - end < whole / 2 ? countIn + 1 : countIn
  // Whole measures up to the one the take starts in, or for a pickup, up
  // to the one after it.
  const countEnd = isPickup ? end : 0
  const counted = Array.from({ length: most }, (_, index) => {
    const start = countEnd + (index - most) * whole
    return { start, end: start + whole, time }
  })
  return {
    start: (countEnd - most * whole) / perSecond,
    between: (from, to) => {
      // A tick more, so that rounding loses no measure that starts just
      // before the last of the time asked for.
      const bars = takeBars(score, first, to * perSecond + 1)
      return [...counted, ...(isPickup ? bars.slice(1) : bars)]
        .flatMap(beatsIn)
        .map(({ tick, isDownbeat }) => ({ time: tick / perSecond, isDownbeat }))
        .filter(({ time: at }) => at >= from && at < to)
    },
  }
}
