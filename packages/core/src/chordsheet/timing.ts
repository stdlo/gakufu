// When the chords of a chord sheet are played: where each stands in the
// measures that are guessed for it, and a strum pattern played over them. All
// of it is counted in ticks.

import { barAt } from '../midi/bars.ts'
import type { TimeSignature } from '../model.ts'
import { createReporter } from '../musicxml/report.ts'
import { measureTicks } from '../ticks.ts'
import type { SheetLine } from './lines.ts'
import { slotStarts, type SheetMeasure } from './measures.ts'
import { readSheet } from './music.ts'

export { slotStarts }

export type TimedChord = {
  start: number
  name: string
  // Which chord of the lines it is, counted from the first. One that a "%"
  // plays again is that chord once more.
  number: number
}

export function timedChords(
  measures: SheetMeasure[],
  time: TimeSignature,
): TimedChord[] {
  const whole = measureTicks(time)
  const timed: TimedChord[] = []
  let typed = 0
  let before: number[] = []
  measures.forEach((measure, index) => {
    const starts = slotStarts(measure, time)
    const numbers: number[] = []
    measure.forEach(({ chord: name, isAgain }, slot) => {
      if (name === undefined) return
      const again = isAgain ? before[numbers.length] : undefined
      const number = again ?? typed
      if (again === undefined) typed += 1
      numbers.push(number)
      timed.push({ start: index * whole + (starts[slot] ?? 0), name, number })
    })
    before = numbers
  })
  return timed
}

// The chords of lines that are a chord sheet from the first to the last, and
// how long all of them take.
export function timeSheet(
  lines: SheetLine[],
  time: TimeSignature,
): { chords: TimedChord[]; ticks: number } {
  const { measures } = readSheet(lines, 0, time, () => false, createReporter())
  return {
    chords: timedChords(measures, time),
    ticks: measures.length * measureTicks(time),
  }
}

// Even steps, played round and round. At one that rings nothing is done, and
// what sounds goes on.
export type StrumRhythm<Step extends string> = {
  steps: (Step | 'ringing')[]
  ticks: number
}

// What is done at a step, which lasts until the next thing that is done.
export type Strum<Step extends string> = {
  step: Step
  start: number
  end: number
}

// A rhythm played over a stretch of measures. One that neither fills whole
// measures nor goes evenly into one starts again with each.
export function strumsOver<Step extends string>(
  { steps, ticks }: StrumRhythm<Step>,
  { start: from, end }: { start: number; end: number },
  time: TimeSignature,
): Strum<Step>[] {
  const whole = measureTicks(time)
  const length = steps.length * ticks
  const isEven = length % whole === 0 || whole % length === 0
  const round = isEven ? length : whole
  const inRound = Array.from({ length: Math.ceil(round / ticks) }, (_, at) => ({
    step: steps[at % steps.length],
    start: at * ticks,
  })).flatMap(({ step, start }) =>
    step === undefined || step === 'ringing' ? [] : [{ step, start }],
  )
  const rounds = Array.from(
    { length: Math.ceil((end - from) / round) },
    (_, index) => from + index * round,
  )
  const done = rounds
    .flatMap((at) =>
      inRound.map(({ step, start }) => ({ step, start: at + start })),
    )
    .filter(({ start }) => start < end)
  return done.map(({ step, start }, index) => ({
    step,
    start,
    end: done[index + 1]?.start ?? end,
  }))
}

// A strum in each chord that is on while it sounds: the one it is struck in,
// and once more where the chord changes.
export function struckIn<Chord extends { start: number }>(
  strum: { start: number; end: number },
  chords: Chord[],
): { chord: Chord; start: number; end: number }[] {
  const struck: { chord: Chord; start: number; end: number }[] = []
  for (let at = barAt(chords, strum.start); at < chords.length; at += 1) {
    const chord = chords[at]
    if (!chord || chord.start >= strum.end) break
    const end = Math.min(chords[at + 1]?.start ?? Infinity, strum.end)
    struck.push({ chord, start: Math.max(chord.start, strum.start), end })
  }
  return struck
}
