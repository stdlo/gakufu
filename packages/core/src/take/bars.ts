// The measures a take is played over, and the beats of its click. Places
// are in the model's ticks, counted from the start of the take's first
// measure.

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

export type Beat = { tick: number; isDownbeat: boolean }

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

// The clicks of a take from one tick up to, but not at, another: a beat
// of each of its measures, after whole measures counted in before the
// first, in its time.
export function takeBeats(
  bars: Bar[],
  countIn: number,
  from: number,
  to: number,
): Beat[] {
  const [first] = bars
  if (!first) return []
  const whole = measureTicks(first.time)
  const counted = Array.from({ length: countIn }, (_, index) => {
    const start = (index - countIn) * whole
    return { start, end: start + whole, time: first.time }
  })
  return [...counted, ...bars]
    .flatMap(beatsIn)
    .filter(({ tick }) => tick >= from && tick < to)
}
