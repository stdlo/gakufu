// When the notes of a whole tab are played: measure by measure, or row after
// row in a tab without bar lines.

import { timeLasting } from '../midi/bars.ts'
import type { TimeSignature } from '../model.ts'
import type { Reporter } from '../musicxml/report.ts'
import { TICKS_PER_QUARTER } from '../ticks.ts'
import type { Over } from './around.ts'
import type { TabBar } from './bars.ts'
import {
  findSpacing,
  timeByLetters,
  timeBySpacing,
  timeWithoutBars,
  type Timed,
} from './rhythm.ts'
import type { StringLine } from './systems.ts'

function endsWithBar({ strings }: { strings: StringLine[] }): boolean {
  const ended = strings.filter(({ body }) => body.endsWith('|'))
  return ended.length * 2 >= strings.length
}

// Whether a tab has no bar lines but at the ends of its rows, where they only
// close the row when it is wider than a measure of thirty-seconds.
export function isWithoutBars(
  systems: { strings: StringLine[] }[],
  bars: TabBar[],
  sixteenths: number,
): boolean {
  const perSystem = Map.groupBy(bars, ({ system }) => system)
  return (
    [...perSystem.values()].every(({ length }) => length === 1) &&
    (!systems.every(endsWithBar) ||
      bars.some(({ width }) => width > sixteenths * 2 + 2))
  )
}

// The time signature that every measure is full in by the letters over it,
// when they all say the same.
export function timeByAllLetters(
  bars: TabBar[],
  overs: Over[],
): TimeSignature | undefined {
  const lengths = new Set(
    bars.map((bar) => {
      const letters = overs[bar.system]?.letters
      return letters ? timeByLetters(bar, letters).length : 0
    }),
  )
  const [length = 0] = lengths
  return bars.length > 1 && lengths.size === 1 && length > 0
    ? timeLasting(length)
    : undefined
}

export type Timing = {
  timed: Timed[]
  // The tick each measure of the text starts at.
  starts: number[]
  // How many onsets were timed by how they are spaced.
  guessed: number
}

export function timeBars(
  bars: TabBar[],
  overs: Over[],
  whole: number,
  reporter: Reporter,
): Timing {
  const sixteenths = whole / (TICKS_PER_QUARTER / 4)
  const { lead, columns } = findSpacing(bars, sixteenths)
  let guessed = 0
  const timed = bars.flatMap((bar, index) => {
    const move = (one: Timed): Timed => ({
      ...one,
      start: one.start + index * whole,
      end: one.end + index * whole,
    })
    const letters = overs[bar.system]?.letters
    const lettered = letters ? timeByLetters(bar, letters) : undefined
    if (lettered && lettered.length <= whole) {
      if (lettered.length < whole) {
        reporter.changed(
          'Measures the letters over them do not fill, ended with rests',
          index,
        )
      }
      return lettered.timed.map(move)
    }
    if (lettered) {
      reporter.changed(
        'Measures the letters over them make too long, timed by spacing',
        index,
      )
    }
    guessed += bar.onsets.length
    return timeBySpacing(
      bar,
      lead,
      columns[index] ?? bar.width,
      sixteenths,
    ).map(move)
  })
  return { timed, starts: bars.map((_, index) => index * whole), guessed }
}

// The same for a tab whose systems run on with no bar lines.
export function timeRows(bars: TabBar[], overs: Over[], whole: number): Timing {
  const starts: number[] = []
  if (bars.every(({ system }) => overs[system]?.letters)) {
    let from = 0
    const timed = bars.flatMap((bar) => {
      const read = timeByLetters(bar, overs[bar.system]?.letters ?? [])
      const start = from
      starts.push(start)
      from += read.length
      return read.timed.map((one) => ({
        ...one,
        start: one.start + start,
        end: one.end + start,
      }))
    })
    return { timed, starts, guessed: 0 }
  }
  const timed = timeWithoutBars(bars, whole / (TICKS_PER_QUARTER / 4))
  const startOf = new Map(timed.map(({ onset, start }) => [onset, start]))
  for (const { onsets } of bars) {
    const [first] = onsets
    starts.push((first && startOf.get(first)) ?? starts.at(-1) ?? 0)
  }
  return { timed, starts, guessed: timed.length }
}
