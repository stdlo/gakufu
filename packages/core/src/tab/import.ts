// A guitar tab in plain text into a score. A tab says which string and fret
// every note is at and next to nothing of how long it lasts, so that is worked
// out from how the frets are spaced, and the report says so first.

import { produce } from 'immer'
import { setChordSymbol, sortLowToHigh } from '../edit.ts'
import { newScore } from '../measures.ts'
import { likelyKey, type Bar } from '../midi/bars.ts'
import { writeChords } from '../midi/notate.ts'
import type { KeySignature, Score, TimeSignature } from '../model.ts'
import {
  createReporter,
  type ImportReport,
  type Reporter,
} from '../musicxml/report.ts'
import { pitchFromMidi } from '../pitch.ts'
import { eventStarts, measureTicks, TICKS_PER_QUARTER } from '../ticks.ts'
import { readFacts, readOver, reportWords, type Over } from './around.ts'
import { readBars, type Onset, type TabBar } from './bars.ts'
import { chordLineIn } from './chordLine.ts'
import type { Timed } from './rhythm.ts'
import { findSystems, TabError } from './systems.ts'
import {
  isWithoutBars,
  timeBars,
  timeByAllLetters,
  timeRows,
  type Timing,
} from './timing.ts'
import { chooseTuning } from './tuning.ts'
import type { IsChordName } from './words.ts'

const COMMON_TIME: TimeSignature = { beats: 4, beatType: 4 }

// As many measures as a Gakufu file may hold.
const MOST_MEASURES = 10_000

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

type Guitar = { tuning: number[]; capo: number }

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
  return writeChords(score, { part: 0, staff: 0, voice: 0 }, chords, bars)
}

function refuseWithoutTab(lines: string[], isChordName: IsChordName): never {
  if (!lines.some((line) => line.trim())) {
    throw new TabError('There is no text here. Paste a tab.')
  }
  if (lines.some((line) => chordLineIn(line, isChordName))) {
    throw new TabError(
      'This is a chord sheet, words with chord names over them, and has no ' +
        'notes to put on a staff. Paste a tab, with a line for each string.',
    )
  }
  throw new TabError(
    'There is no tab in this text. A tab has a line of dashes for each ' +
      'string, four lines or more together, with the frets on them.',
  )
}

// Reads the tab in a text. `isChordName` tells the chord names over a tab from
// words. A score whose text gives no title has an empty one.
export function importTab(
  text: string,
  id: string,
  isChordName: IsChordName,
): { score: Score; report: ImportReport } {
  const { systems, below, otherSystems } = findSystems(text)
  const [firstSystem] = systems
  if (!firstSystem) return refuseWithoutTab(below, isChordName)

  // These are told of by the measure of the text, which in a tab without bar
  // lines is a whole row.
  const details = createReporter()
  const bars: TabBar[] = []
  const firstBars = systems.map(({ strings }, system) => {
    const first = bars.length
    bars.push(...readBars(strings, system, first, details))
    return first
  })
  if (!bars.some(({ onsets }) => onsets.length > 0)) {
    throw new TabError('The tab has no fret numbers, so there are no notes.')
  }

  const size = firstSystem.strings.length
  const overs = systems.map((system, index) =>
    readOver(
      system,
      bars.filter((bar) => bar.system === index),
      isChordName,
    ),
  )
  const facts = readFacts(firstSystem.above, below, size, isChordName)
  const time = facts.time ?? timeByAllLetters(bars, overs) ?? COMMON_TIME
  const whole = measureTicks(time)
  const isRunningOn = isWithoutBars(
    systems,
    bars,
    whole / (TICKS_PER_QUARTER / 4),
  )
  const timing = isRunningOn
    ? timeRows(bars, overs, whole)
    : timeBars(bars, overs, whole, details)
  const lastEnd = timing.timed.reduce((last, { end }) => Math.max(last, end), 0)
  const measures = isRunningOn ? Math.ceil(lastEnd / whole) : bars.length
  if (measures > MOST_MEASURES) {
    throw new TabError(`The tab is too long: it has ${measures} measures.`)
  }

  const reporter = createReporter()
  if (timing.guessed > 0) {
    reporter.changed(
      'Rhythm: a text tab does not say how long its notes last, so their ' +
        'lengths are a guess from how they are spaced',
      0,
      timing.guessed,
    )
  }
  if (isRunningOn) {
    reporter.changed(
      `Bar lines: the tab has none, so it is cut into measures of ` +
        `${time.beats}/${time.beatType}`,
      0,
    )
  }
  if (!facts.time) {
    reporter.changed(
      'Time signature: the text gives none, so ' +
        `${time.beats}/${time.beatType}`,
      0,
    )
  }
  reporter.changed(
    'Key signature: a tab has none, so the one that fits the notes best',
    0,
  )
  if (size !== 6) {
    reporter.changed(
      `Instrument: the tab has ${size} strings, and is now a guitar part ` +
        'with that tuning',
      0,
    )
  }
  if (otherSystems > 0) {
    reporter.dropped(
      `Rows of strings that do not have ${size} strings`,
      0,
      otherSystems,
    )
  }

  systems.forEach(({ above, strings }, index) => {
    const bar = firstBars[index] ?? 0
    const over = overs[index]
    const used = [facts.used, ...(over ? [over.used] : [])]
    reportWords(above, used, bar, isChordName, details)
    if (over && over.strays > 0) {
      details.dropped(
        'Words on a line of chords, such as "(hold)"',
        bar,
        over.strays,
      )
    }
    for (const { after } of strings) {
      if (after) details.dropped('Words after a string, such as "x2"', bar)
    }
  })
  reportWords(below, [facts.used], bars.length - 1, isChordName, details)
  const names = placeChords(bars, overs, timing, { whole, measures }, details)

  const guitar: Guitar = {
    tuning: chooseTuning(systems, facts.tuning, size, details),
    capo: facts.capo ?? 0,
  }
  const key = likelyKey(
    timing.timed.flatMap(({ onset }) =>
      onset.frets.map((place) => midiAt(guitar, place)),
    ),
  )
  const empty = produce(
    newScore({
      id,
      title: facts.title,
      instrument: 'guitar',
      key,
      time,
      measures,
    }),
    ({ parts: [part] }) => {
      if (!part) return
      part.tuning = guitar.tuning
      part.showTab = true
      if (guitar.capo > 0) part.capo = guitar.capo
    },
  )
  const written = writeNotes(empty, timing.timed, guitar, key, time)
  const measureOf = (bar: number) =>
    Math.min(measures - 1, Math.floor((timing.starts[bar] ?? 0) / whole))
  return {
    score: writeChordNames(written, names, whole),
    report: {
      items: [
        ...reporter.report.items,
        ...details.report.items.map((item) => ({
          ...item,
          firstMeasure: measureOf(item.firstMeasure),
        })),
      ],
    },
  }
}
