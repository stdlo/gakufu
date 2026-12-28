// When each fret of a tab is played, in the model's ticks: from the letters
// over it when it has them, and otherwise from how it is spaced.

import { TICKS_PER_QUARTER } from '../ticks.ts'
import type { Onset, TabBar } from './bars.ts'
import { TabError } from './systems.ts'
import type { Above } from './words.ts'

export type Timed = { start: number; end: number; onset: Onset }

const SIXTEENTH = TICKS_PER_QUARTER / 4
// The parts a sixteenth is divided into for a measure with too many notes for
// sixteenths: none, thirty-seconds, and sixty-fourths.
const DIVISIONS = [1, 2, 4]
// How many dashes at the ends of a measure may be there only for looks.
const MOST_PADDING = 2

// How the columns of a tab's measures are read.
export type Spacing = {
  // The dashes before the first beat of every measure.
  lead: number
  // The columns that make the whole measure, for each measure.
  columns: number[]
}

function lastColumn({ onsets }: TabBar, lead: number): number {
  return (onsets.at(-1)?.column ?? lead) - lead
}

// How far these measures' notes are from sixteenths, on average, when so many
// columns at the end of each are padding.
function roughness(
  bars: TabBar[],
  lead: number,
  padding: number,
  sixteenths: number,
): number {
  const errors = bars.flatMap((bar) =>
    bar.onsets.map(({ column }) => {
      const place = ((column - lead) * sixteenths) / (bar.width - padding)
      return Math.abs(place - Math.round(place))
    }),
  )
  return errors.reduce((sum, error) => sum + error, 0) / errors.length
}

// Finds the padding of a tab's measures. When no measure has a note in its
// first column, those dashes are padding. Then, if every measure is as wide as
// a grid of eighths, sixteenths, or finer notes, but for a column or two, that
// grid is what its columns are. If not, the padding is what brings the notes
// nearest to sixteenths.
export function findSpacing(bars: TabBar[], sixteenths: number): Spacing {
  const lead = bars.reduce(
    (least, { onsets }) => Math.min(least, onsets[0]?.column ?? least),
    MOST_PADDING,
  )
  const grids = [sixteenths / 2, ...DIVISIONS.map((by) => sixteenths * by)]
  const onGrid = bars.map((bar) =>
    grids.find(
      (columns) =>
        columns <= bar.width &&
        columns >= bar.width - MOST_PADDING &&
        lastColumn(bar, lead) < columns,
    ),
  )
  if (onGrid.every((columns) => columns !== undefined)) {
    return { lead, columns: onGrid }
  }
  const choices = Array.from({ length: MOST_PADDING + 1 }, (_, i) => i)
    .filter((padding) =>
      bars.every((bar) => lastColumn(bar, lead) < bar.width - padding),
    )
    .map((padding) => ({
      padding,
      roughness: roughness(bars, lead, padding, sixteenths),
    }))
  const { padding } = choices.reduce(
    (best, choice) => (choice.roughness < best.roughness ? choice : best),
    { padding: 0, roughness: Infinity },
  )
  return { lead, columns: bars.map(({ width }) => width - padding) }
}

// Each onset at the place its column has in the measure, moved to a sixteenth
// of its own, and lasting until the next.
export function timeBySpacing(
  bar: TabBar,
  lead: number,
  columns: number,
  sixteenths: number,
): Timed[] {
  const { onsets } = bar
  const division = DIVISIONS.find((by) => onsets.length <= sixteenths * by)
  if (!division) {
    throw new TabError(
      `One measure of the tab has ${onsets.length} notes one after another, ` +
        `more than its time signature has room for.`,
    )
  }
  const slots = sixteenths * division
  let previous = -1
  const places = onsets.map(({ column }, index) => {
    const nearest = Math.round(((column - lead) * slots) / columns)
    const latest = slots - (onsets.length - index)
    previous = Math.min(latest, Math.max(previous + 1, nearest))
    return previous
  })
  const ticks = SIXTEENTH / division
  return onsets.map((onset, index) => ({
    onset,
    start: (places[index] ?? 0) * ticks,
    end: (places[index + 1] ?? slots) * ticks,
  }))
}

// The onsets of a tab with no bar lines, whose systems follow one another. The
// distance most of its notes are apart is taken as an eighth. A note stops at
// the end of its measure, and the last one at the end of its row.
export function timeWithoutBars(bars: TabBar[], sixteenths: number): Timed[] {
  const lead = Math.min(...bars.map(({ onsets }) => onsets[0]?.column ?? 0))
  let from = 0
  const placed = bars.flatMap((bar) => {
    const start = from - lead
    from += bar.width - lead
    return bar.onsets.map((onset) => ({ onset, column: start + onset.column }))
  })
  const gaps = placed
    .slice(1)
    .map(({ column }, index) => column - (placed[index]?.column ?? 0))
  const [eighth = 2] = [...Map.groupBy(gaps, (gap) => gap)]
    .toSorted(([a, as], [b, bs]) => bs.length - as.length || a - b)
    .map(([gap]) => gap)
  let previous = -1
  const places = placed.map(({ column }) => {
    previous = Math.max(previous + 1, Math.round((column * 2) / eighth))
    return previous
  })
  const rowEnd = Math.max(previous + 1, Math.round((from * 2) / eighth))
  return placed.map(({ onset }, index) => {
    const place = places[index] ?? 0
    const barEnd = (Math.floor(place / sixteenths) + 1) * sixteenths
    return {
      onset,
      start: place * SIXTEENTH,
      end: Math.min(places[index + 1] ?? rowEnd, barEnd) * SIXTEENTH,
    }
  })
}

function isOver(letter: Above<number>, bar: TabBar, onset: Onset): boolean {
  const column = letter.column - bar.start
  return column >= onset.column && column < onset.column + onset.width
}

// Whether every fret of these measures has a length written over it.
export function areLettered(bars: TabBar[], letters: Above<number>[]): boolean {
  return bars.every((bar) =>
    bar.onsets.every((onset) =>
      letters.some((letter) => isOver(letter, bar, onset)),
    ),
  )
}

// A measure's onsets with the lengths written over them, one after another. A
// length with no fret under it is a rest.
export function timeByLetters(
  bar: TabBar,
  letters: Above<number>[],
): { timed: Timed[]; length: number } {
  const timed: Timed[] = []
  let length = 0
  for (const letter of letters) {
    const { column, value } = letter
    if (column < bar.start || column >= bar.start + bar.width) continue
    const onset = bar.onsets.find((one) => isOver(letter, bar, one))
    if (onset) timed.push({ onset, start: length, end: length + value })
    length += value
  }
  return { timed, length }
}
