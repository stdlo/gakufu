// The tempo of every measure of a score, from the numbers and the words
// written over it.

import type { MeasureMeta } from './model.ts'
import { readTempoWords } from './tempoWords.ts'
import { TICKS_PER_QUARTER } from './ticks.ts'

export const DEFAULT_TEMPO = 120

// The tempo from a tick of a measure on, in quarter notes a minute.
export type TempoStep = { from: number; tempo: number }

// A gradual change is played in steps, as MuseScore plays it: one to a
// quarter note of its length, and never fewer than this many.
const FEWEST_STEPS = 8

// The tempo a measure's own marks set at its start, if they set one.
export function speedSet(meta: MeasureMeta): number | undefined {
  if (meta.tempo !== undefined) return meta.tempo
  const words = meta.tempoWords && readTempoWords(meta.tempoWords)
  return words && words.kind === 'tempo' ? words.tempo : undefined
}

// The tempo that "Tempo I" goes back to.
export function firstTempo(measures: MeasureMeta[]): number {
  return (
    measures.map(speedSet).find((set) => set !== undefined) ?? DEFAULT_TEMPO
  )
}

export function hasTempoMark(meta: MeasureMeta): boolean {
  return meta.tempo !== undefined || meta.tempoWords !== undefined
}

// Whether the music before a measure comes to a close there, and what follows
// is not its continuation: at a Fine, a jump, a repeat sign, the start of the
// coda, and the double barline before a new key.
export function closesBefore(measures: MeasureMeta[], index: number): boolean {
  const before = measures[index - 1]
  const after = measures[index]
  if (!before || !after) return false
  return Boolean(
    before.fine ||
    before.jump ||
    before.repeatEnd ||
    after.repeatStart ||
    after.coda ||
    before.key.fifths !== after.key.fifths,
  )
}

// The tempo each measure is played at: where it starts, and each step a
// "rit." or an "accel." changes it by on the way. `ticks` is how long each
// measure lasts.
//
// A tempo belongs to the place in the score where it is written, so a
// repeat goes back to the tempo its first measure had. A "rit." or an
// "accel." lasts until the next tempo mark, or until the music comes to a
// close, and by then it is as much slower or faster as MuseScore makes it.
// After that close the last tempo a number or a word set holds again, and so
// it does at "a tempo" and at words that give no speed of their own. "Tempo
// I" goes back to the first tempo of the score.
export function measureTempos(
  measures: MeasureMeta[],
  ticks: number[],
): TempoStep[][] {
  const steps: TempoStep[][] = []
  const first = firstTempo(measures)
  let settled = DEFAULT_TEMPO
  let now = settled
  measures.forEach((meta, index) => {
    // A measure inside a gradual change has its steps already.
    if (steps[index]) return
    const words = meta.tempoWords ? readTempoWords(meta.tempoWords) : undefined
    const set =
      speedSet(meta) ?? (words?.kind === 'tempoPrimo' ? first : undefined)
    if (set !== undefined) settled = set
    const goesOnChanged = hasTempoMark(meta)
      ? words?.kind === 'change' && set === undefined
      : true
    if (!goesOnChanged || closesBefore(measures, index)) now = settled
    if (words?.kind !== 'change') {
      steps.push([{ from: 0, tempo: now }])
      return
    }
    const next = measures.findIndex(
      (later, at) =>
        at > index && (hasTempoMark(later) || closesBefore(measures, at)),
    )
    const lengths = ticks.slice(index, next === -1 ? measures.length : next)
    const target = now * words.factor
    steps.push(...gradually(now, target, lengths))
    now = target
  })
  return steps
}

// The steps of a change from one tempo to another over measures of these
// lengths, measure by measure. The last step stops short of the tempo the
// change ends at, which the music after it starts in.
function gradually(from: number, to: number, lengths: number[]): TempoStep[][] {
  const total = lengths.reduce((sum, length) => sum + length, 0)
  const count = Math.max(FEWEST_STEPS, Math.floor(total / TICKS_PER_QUARTER))
  const changes = Array.from({ length: count }, (_, step) => ({
    tick: Math.floor((step * total) / count),
    tempo: from + ((to - from) * step) / count,
  }))
  let start = 0
  return lengths.map((length) => {
    const before = changes.findLast(({ tick }) => tick <= start)
    const inside = changes.filter(
      ({ tick }) => tick > start && tick < start + length,
    )
    const steps = [
      { from: 0, tempo: before?.tempo ?? from },
      ...inside.map(({ tick, tempo }) => ({ from: tick - start, tempo })),
    ]
    start += length
    return steps
  })
}
