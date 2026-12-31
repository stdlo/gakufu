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

// A "rit." or an "accel.": the measures it runs over, and the tempos it
// goes from and towards.
type Gradual = { first: number; count: number; from: number; to: number }

// A measure's tempo as far as the marks say it, whatever its notes are:
// the one it is played at throughout, or the gradual change it is in.
type Pace = { tempo: number } | Gradual

// The paces last read from the marks of a score's measures. An edit to the
// notes leaves the measures marked as they were, so a long score's marks
// are not read again for each changed note.
const lastPaces = new WeakMap<MeasureMeta[], Pace[]>()

// The pace of each measure.
//
// A tempo belongs to the place in the score where it is written, so a
// repeat goes back to the tempo its first measure had. A "rit." or an
// "accel." lasts until the next tempo mark, or until the music comes to a
// close, and by then it is as much slower or faster as MuseScore makes it.
// After that close the last tempo a number or a word set holds again, and so
// it does at "a tempo" and at words that give no speed of their own. "Tempo
// I" goes back to the first tempo of the score.
function pacesOf(measures: MeasureMeta[]): Pace[] {
  const last = lastPaces.get(measures)
  if (last) return last
  const paces: Pace[] = []
  const first = firstTempo(measures)
  let settled = DEFAULT_TEMPO
  let now = settled
  measures.forEach((meta, index) => {
    // A measure inside a gradual change has its pace already.
    if (paces[index]) return
    const words = meta.tempoWords ? readTempoWords(meta.tempoWords) : undefined
    const set =
      speedSet(meta) ?? (words?.kind === 'tempoPrimo' ? first : undefined)
    if (set !== undefined) settled = set
    const goesOnChanged = hasTempoMark(meta)
      ? words?.kind === 'change' && set === undefined
      : true
    if (!goesOnChanged || closesBefore(measures, index)) now = settled
    if (words?.kind !== 'change') {
      paces.push({ tempo: now })
      return
    }
    const goesOn = (at: number) => {
      const later = measures[at]
      return later && !hasTempoMark(later) && !closesBefore(measures, at)
    }
    let count = 1
    while (goesOn(index + count)) count += 1
    const change = { first: index, count, from: now, to: now * words.factor }
    paces.push(...Array.from({ length: count }, () => change))
    now = change.to
  })
  lastPaces.set(measures, paces)
  return paces
}

// The steps of each measure a gradual change runs over. `ticksOf` is how
// long a measure lasts, which takes every note of it.
function stepsOf(
  change: Gradual,
  ticksOf: (measure: number) => number,
): TempoStep[][] {
  const lengths = Array.from({ length: change.count }, (_, measure) =>
    ticksOf(change.first + measure),
  )
  return gradually(change.from, change.to, lengths)
}

// The tempo each measure is played at: where it starts, and each step a
// "rit." or an "accel." changes it by on the way.
export function measureTempos(
  measures: MeasureMeta[],
  ticksOf: (measure: number) => number,
): TempoStep[][] {
  return pacesOf(measures).flatMap((pace, index) => {
    if ('tempo' in pace) return [[{ from: 0, tempo: pace.tempo }]]
    return pace.first === index ? stepsOf(pace, ticksOf) : []
  })
}

// The tempo a measure starts at. Only the measures of a gradual change it
// is in are asked how long they last.
export function tempoAtStart(
  measures: MeasureMeta[],
  measure: number,
  ticksOf: (measure: number) => number,
): number {
  const pace = pacesOf(measures)[measure]
  if (!pace) return DEFAULT_TEMPO
  if ('tempo' in pace) return pace.tempo
  const [first] = stepsOf(pace, ticksOf)[measure - pace.first] ?? []
  return first?.tempo ?? DEFAULT_TEMPO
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
  let now = from
  let come = 0
  return lengths.map((length) => {
    const steps = [{ from: 0, tempo: now }]
    let change = changes[come]
    while (change && change.tick < start + length) {
      now = change.tempo
      if (change.tick === start) steps.splice(0, 1, { from: 0, tempo: now })
      else steps.push({ from: change.tick - start, tempo: now })
      come += 1
      change = changes[come]
    }
    start += length
    return steps
  })
}
