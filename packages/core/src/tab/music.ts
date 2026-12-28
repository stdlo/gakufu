// The systems of a tab into notes and chord names. A tab says which string
// and fret every note is at and next to nothing of how long it lasts, so
// that is worked out from how the frets are spaced.

import { reportUnsung } from '../chordsheet/facts.ts'
import type { SheetLine } from '../chordsheet/lines.ts'
import { setChordSymbol } from '../marks.ts'
import { sortLowToHigh } from '../edit.ts'
import type { Bar } from '../midi/bars.ts'
import { writeChords } from '../midi/notate.ts'
import type { KeySignature, Score, TimeSignature } from '../model.ts'
import {
  createReporter,
  type ImportReport,
  type Reporter,
} from '../musicxml/report.ts'
import { pitchFromMidi } from '../pitch.ts'
import { eventStarts, measureTicks, TICKS_PER_QUARTER } from '../ticks.ts'
import { readOver, type Over } from './around.ts'
import { readBars, type Onset, type TabBar } from './bars.ts'
import type { Timed } from './rhythm.ts'
import type { StringLine } from './systems.ts'
import { isWithoutBars, timeBars, timeRows, type Timing } from './timing.ts'

// The chord names of a tab by the tick they stand at: each goes to the
// nearest fret of its measure, or to the start of a measure of rest.
function placeChords(
  bars: TabBar[],
  overs: Over[],
  { timed, starts }: Timing,
  size: { whole: number; measures: number },
  reporter: Reporter,
): Map<number, string> {
  const startOf = new Map<Onset, number>(
    timed.map(({ onset, start }) => [onset, start]),
  )
  const barsOf = Map.groupBy(
    bars.map((bar, index) => ({ bar, index })),
    ({ bar }) => bar.system,
  )
  const placed = new Map<number, string>()
  overs.forEach(({ chords }, system) => {
    const inSystem = barsOf.get(system) ?? []
    for (const { column, value } of chords) {
      const under =
        inSystem.findLast(({ bar }) => bar.start <= column) ?? inSystem[0]
      if (!under) continue
      const { bar, index } = under
      const away = (onset: Onset) => Math.abs(bar.start + onset.column - column)
      const [nearest] = bar.onsets.toSorted((a, b) => away(a) - away(b))
      const tick = nearest ? startOf.get(nearest) : starts[index]
      const isPlace =
        tick !== undefined &&
        !placed.has(tick) &&
        (nearest || tick % size.whole === 0) &&
        tick < size.whole * size.measures
      if (isPlace) placed.set(tick, value)
      else reporter.dropped('Chord names with no note of their own', index)
    }
  })
  return placed
}

function writeChordNames(
  score: Score,
  names: Map<number, string>,
  whole: number,
): Score {
  const inMeasure = Map.groupBy(names, ([tick]) => Math.floor(tick / whole))
  return [...inMeasure].reduce((named, [measure, those]) => {
    const [voice] = named.parts[0]?.staves[0]?.measures[measure]?.voices ?? []
    const starts = voice ? eventStarts(voice) : []
    return those.reduce((changed, [tick, name]) => {
      const event = starts.indexOf(tick - measure * whole)
      const ref = { part: 0, staff: 0, measure, voice: 0, event }
      return setChordSymbol(changed, ref, name)
    }, named)
  }, score)
}

export type Guitar = { tuning: number[]; capo: number }

function midiAt(
  { tuning, capo }: Guitar,
  { string, fret }: { string: number; fret: number },
): number {
  return (tuning.at(-string) ?? 0) + capo + fret
}

function writeNotes(
  score: Score,
  timed: Timed[],
  guitar: Guitar,
  key: KeySignature,
  time: TimeSignature,
): Score {
  const whole = measureTicks(time)
  const chords = timed.map(({ start, end, onset }) => {
    const notes = onset.frets.map((place) => ({
      ...pitchFromMidi(midiAt(guitar, place), key),
      ...place,
    }))
    sortLowToHigh(notes)
    return { start, end, notes }
  })
  const bars = score.measures.map((_, index): Bar => ({
    start: index * whole,
    end: (index + 1) * whole,
    time,
  }))
  const first = { part: 0, staff: 0, measure: 0, voice: 0 }
  return writeChords(score, first, chords, bars)
}

// A system with its measures and what is written over it.
type Row = {
  strings: StringLine[]
  bars: TabBar[]
  over: Over
  // What was found on its strings, by its own measures.
  found: ImportReport
}

// A system with the lines before and after it that are about it.
export type TabRow = Row & { above: SheetLine[]; below: SheetLine[] }

export function readRow(
  strings: StringLine[],
  system: number,
  above: SheetLine[],
): Row {
  const reporter = createReporter()
  const bars = readBars(strings, system, 0, reporter)
  return {
    strings,
    bars,
    over: readOver(above, bars),
    found: reporter.report,
  }
}

// Systems that follow each other with nothing else to play between them, as
// notes at their ticks from the start of the score.
export type TabMusic = {
  // The index in the score of its first measure.
  first: number
  measures: number
  timed: Timed[]
  // The chord names by the tick they stand at.
  names: Map<number, string>
  // How many onsets were timed by how they are spaced.
  guessed: number
  // Its rows have no bar lines.
  isRunningOn: boolean
}

const WORDS_AROUND = 'Lines of words, such as lyrics and comments'

export function readTab(
  rows: TabRow[],
  overs: Over[],
  first: number,
  time: TimeSignature,
  used: Set<SheetLine>,
  reporter: Reporter,
): TabMusic {
  const whole = measureTicks(time)
  // These are told of by the measure of the text, which in a tab without bar
  // lines is a whole row.
  const details = createReporter()
  const bars: TabBar[] = []
  const firstBars = rows.map((row) => {
    const firstBar = bars.length
    bars.push(...row.bars)
    for (const { what, outcome, count, firstMeasure } of row.found.items) {
      details[outcome](what, firstBar + firstMeasure, count)
    }
    return firstBar
  })
  const isRunningOn = isWithoutBars(rows, bars, whole / (TICKS_PER_QUARTER / 4))
  const timing = isRunningOn
    ? timeRows(bars, overs, whole)
    : timeBars(bars, overs, whole, details)
  const lastEnd = timing.timed.reduce((last, { end }) => Math.max(last, end), 0)
  const measures = isRunningOn
    ? Math.max(1, Math.ceil(lastEnd / whole))
    : bars.length

  rows.forEach(({ strings, above, below }, index) => {
    const bar = firstBars[index] ?? 0
    const lastBar = (firstBars[index + 1] ?? bars.length) - 1
    reportUnsung(above, used, WORDS_AROUND, bar, details)
    for (const { after } of strings) {
      if (after) details.dropped('Words after a string, such as “x2”', bar)
    }
    reportUnsung(below, used, WORDS_AROUND, lastBar, details)
  })
  const names = placeChords(bars, overs, timing, { whole, measures }, details)

  for (const { what, outcome, count, firstMeasure } of details.report.items) {
    const measure = Math.floor((timing.starts[firstMeasure] ?? 0) / whole)
    const last = Math.max(0, measures - 1)
    reporter[outcome](what, first + Math.min(last, measure), count)
  }
  if (isRunningOn && lastEnd < measures * whole) {
    reporter.changed(
      'The last measure of a tab without bar lines, filled up with rests',
      first + measures - 1,
    )
  }
  const start = first * whole
  return {
    first,
    measures,
    timed: timing.timed.map((one) => ({
      ...one,
      start: one.start + start,
      end: one.end + start,
    })),
    names: new Map([...names].map(([tick, name]) => [tick + start, name])),
    guessed: timing.guessed,
    isRunningOn,
  }
}

// The keys of a piano that the notes of tabs are, one for each.
export function midisOf(tabs: TabMusic[], guitar: Guitar): number[] {
  return tabs
    .flatMap(({ timed }) => timed)
    .flatMap(({ onset }) => onset.frets.map((place) => midiAt(guitar, place)))
}

// Writes the notes and the chord names of tabs into a score that has rests
// where they go.
export function writeTabs(
  score: Score,
  tabs: TabMusic[],
  guitar: Guitar,
  key: KeySignature,
  time: TimeSignature,
): Score {
  const timed = tabs.flatMap((tab) => tab.timed)
  const names = new Map(tabs.flatMap((tab) => [...tab.names]))
  const written = writeNotes(score, timed, guitar, key, time)
  return writeChordNames(written, names, measureTicks(time))
}
