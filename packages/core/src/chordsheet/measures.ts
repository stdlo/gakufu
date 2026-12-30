// The measures of a chord sheet. It has no note lengths and seldom a bar
// line, so both are a guess: a chord lasts a measure, with the words up to
// the next chord. Where it has bar lines, they are
// its measures.

import { lyricsWithin } from '../file.ts'
import { joinLyrics } from '../lyricText.ts'
import type { Event, TimeSignature } from '../model.ts'
import {
  beatOf,
  durationTicks,
  measureTicks,
  TICKS_PER_QUARTER,
} from '../ticks.ts'
import { restsFor } from '../fill.ts'
import type { Mark } from '../tab/chordLine.ts'
import type { Above } from '../tab/words.ts'
import { slotsUnder, syllablesIn, type Slot, type Syllable } from './slots.ts'

// A measure as the slots that share it, each an even step after the one
// before. An empty slot is a step on which what came before goes on.
export type SheetMeasure = Slot[]

const EIGHTH = TICKS_PER_QUARTER / 2
const SIXTY_FOURTH = TICKS_PER_QUARTER / 16

// Into how many even steps a measure may be cut, fewest first: a whole
// measure, its halves, its beats, and the parts of a beat down to the
// shortest. Down to an eighth note that is 1, 2, 4, and 8 in 4/4, and 1, 2,
// and 6 in 6/8.
function stepCounts(time: TimeSignature, shortest: number): number[] {
  const whole = measureTicks(time)
  const beat = durationTicks(beatOf(time))
  const inBeat = [2, 1, 1 / 2, 1 / 4, 1 / 8, 1 / 16]
    .map((quarters) => quarters * TICKS_PER_QUARTER)
    .filter(
      (length) => length < beat && length >= shortest && beat % length === 0,
    )
  const lengths = [
    whole,
    ...((whole / beat) % 2 === 0 ? [whole / 2] : []),
    beat,
    ...inBeat,
  ]
  return [...new Set(lengths.map((length) => whole / length))]
}

// The most slots a measure may have when its steps are no shorter than this.
function mostSlots(time: TimeSignature, shortest: number): number {
  return stepCounts(time, shortest).at(-1) ?? 1
}

// Some slots as measures of at most so many, each as full as the others.
function evenly(slots: Slot[], most: number): SheetMeasure[] {
  const measures: SheetMeasure[] = []
  const count = Math.ceil(slots.length / most)
  let from = 0
  for (let left = count; left > 0; left -= 1) {
    const size = Math.ceil((slots.length - from) / left)
    measures.push(slots.slice(from, from + size))
    from += size
  }
  return measures
}

// A slot with one more syllable after those it has.
function withSyllable(slot: Slot, more: Syllable): Slot {
  const syllable = slot.syllable ? joinLyrics(slot.syllable, more) : more
  return { ...slot, syllable }
}

// Some slots that only the first may have a chord in, as at most so many: with
// more words than that, words share a place.
function atMost(slots: Slot[], most: number): Slot[] {
  const size = Math.ceil(slots.length / most)
  return slots.reduce<Slot[]>((places, slot, index) => {
    const last = places.at(-1)
    if (index % size === 0 || !last || !slot.syllable) places.push(slot)
    else places.splice(-1, 1, withSyllable(last, slot.syllable))
    return places
  }, [])
}

// The measures of a line of words with its chords: one for each chord, with
// the words up to the next. Words before the first chord have measures of
// their own, of as many words as a measure has eighth notes.
export function measuresOfLine(
  slots: Slot[],
  time: TimeSignature,
): SheetMeasure[] {
  const most = mostSlots(time, EIGHTH)
  const groups: Slot[][] = []
  for (const slot of slots) {
    const last = groups.at(-1)
    if (last && !slot.chord) last.push(slot)
    else groups.push([slot])
  }
  return groups.flatMap((group) =>
    group[0]?.chord ? [atMost(group, most)] : evenly(group, most),
  )
}

// The most words before a line's first chord that lead into it.
const MOST_LEADING_IN = 3

// How many words at the start of a line lead into its first chord, and so are
// sung at the end of the measure before.
export function wordsLeadingIn(slots: Slot[]): number {
  const words = slots.findIndex(({ chord }) => chord !== undefined)
  return words <= MOST_LEADING_IN ? Math.max(0, words) : 0
}

// A measure with these words at its end, leading into the next.
export function withLeadIn(measure: SheetMeasure, words: Slot[]): SheetMeasure {
  const last = measure.at(-1)
  const syllables = words.flatMap(({ syllable }) => syllable ?? [])
  if (!last || syllables.length === 0) return measure
  return measure.with(-1, { ...last, leadIn: syllables.reduce(joinLyrics) })
}

// What stands between two bar lines as a measure, or as several when it has
// more than one can hold.
export function measuresOfBar(
  slots: Slot[],
  time: TimeSignature,
): SheetMeasure[] {
  return evenly(slots, mostSlots(time, SIXTY_FOURTH))
}

// A measure once more, with its chords and not its words.
function playedAgain(measure: SheetMeasure): SheetMeasure {
  return measure.map(({ chord }) => (chord ? { chord, isAgain: true } : {}))
}

// The measures of a line of chords alone, with no bar lines: one for each
// chord, and the measure before once more for a "%".
export function measuresOfChords(
  marks: Mark[],
  before: SheetMeasure | undefined,
): SheetMeasure[] {
  const measures: SheetMeasure[] = []
  for (const mark of marks) {
    const last = measures.at(-1) ?? before
    if (mark.kind === 'chord') measures.push([{ chord: mark.name }])
    else if (mark.kind === 'again' && last) measures.push(playedAgain(last))
  }
  return measures
}

// What stands between two bar lines, or before the first or after the last.
type Cell = {
  // The column of its bar line, and the one right after that.
  from: number
  start: number
  // The column of the next bar line.
  to: number
  // The column of the chord after the next bar line.
  nextChord: number
  marks: Mark[]
}

// Narrower than this and with nothing in it, what is between two bar lines
// is not a measure.
const NARROWEST_MEASURE = 3

function cellsOf(marks: Mark[]): Cell[] {
  const cellAt = (from: number, start: number): Cell => ({
    from,
    start,
    to: Infinity,
    nextChord: Infinity,
    marks: [],
  })
  let cell = cellAt(0, 0)
  const cells = [cell]
  for (const mark of marks) {
    if (mark.kind === 'bar') {
      cell.to = mark.column
      cell = cellAt(mark.column, mark.column + mark.width)
      cells.push(cell)
    } else {
      const last = cells.at(-2)
      if (last && cell.marks.length === 0 && mark.kind === 'chord') {
        last.nextChord = mark.column
      }
      cell.marks.push(mark)
    }
  }
  return cells
}

// The chords of a cell, each at its column, for the words under it. One
// right after the bar line stands at the bar line.
function chordsOfCell({ from, start, marks }: Cell): Above<string>[] {
  return marks.flatMap((mark, index) => {
    if (mark.kind !== 'chord') return []
    const isFirst = index === 0 && mark.column <= start + 1
    return [{ column: isFirst ? from : mark.column, value: mark.name }]
  })
}

// The measures of a line of chords with bar lines, and of the words under
// it, if any. What stands between two bar lines is a measure: its chords
// and the words under them, or where there are none each "." or "/" as a
// step on which the chord before goes on. A "%" has the chords of the
// measure before. Words before the first bar line have a measure of their
// own.
export function measuresInBars(
  marks: Mark[],
  words: string,
  time: TimeSignature,
  before: SheetMeasure | undefined,
): SheetMeasure[] {
  const syllables = syllablesIn(words)
  const lineEnd = syllables.at(-1)?.end ?? 0
  const cells = cellsOf(marks).filter(
    ({ start, to, marks: inside }, index) =>
      index === 0 ||
      inside.length > 0 ||
      (to < Infinity && to - start >= NARROWEST_MEASURE),
  )
  const lastCell = cells.at(-1)
  if (lastCell) lastCell.to = Infinity
  const measures: SheetMeasure[] = []
  let next = 0
  cells.forEach((cell, index) => {
    const first = next
    // A word that runs on under the chord after the bar line is that
    // chord's.
    let word = syllables[next]
    while (word && word.column < cell.to && word.end <= cell.nextChord) {
      next += 1
      word = syllables[next]
    }
    const under = syllables.slice(first, next)
    const isBeforeBars = index === 0 && cell.marks.length === 0
    if (isBeforeBars && under.length === 0) return
    let chords = chordsOfCell(cell)
    let alone: SheetMeasure = cell.marks.map((mark) =>
      mark.kind === 'chord' ? { chord: mark.name } : {},
    )
    if (
      chords.length === 0 &&
      cell.marks.some(({ kind }) => kind === 'again')
    ) {
      alone = playedAgain(measures.at(-1) ?? before ?? [])
      const width = (Math.min(cell.to, lineEnd) - cell.from) / alone.length
      chords = alone.flatMap(({ chord }, step) =>
        chord ? [{ column: cell.from + step * width, value: chord }] : [],
      )
    }
    if (alone.length === 0) alone = [{}]
    const isAgain = alone.some((slot) => slot.isAgain)
    const slots =
      under.length > 0
        ? slotsUnder(chords, under).map((slot) =>
            slot.chord && isAgain ? { ...slot, isAgain } : slot,
          )
        : alone
    for (const measure of measuresOfBar(slots, time)) measures.push(measure)
  })
  return measures
}

// What starts at one place of a measure.
type Onset = { slot: Slot; start: number }

// Puts the words that lead into the next measure over rests on the last beat,
// after any that are there.
function withWordsLeadingIn(
  onsets: Onset[],
  leadIn: Syllable | undefined,
  time: TimeSignature,
): Onset[] {
  if (!leadIn) return onsets
  const lastBeat = measureTicks(time) - durationTicks(beatOf(time))
  const last = onsets.at(-1)
  if (last && last.start >= lastBeat) {
    return onsets.with(-1, { ...last, slot: withSyllable(last.slot, leadIn) })
  }
  return [...onsets, { slot: { syllable: leadIn }, start: lastBeat }]
}

// The tick each slot of a measure starts at.
export function slotStarts(
  measure: SheetMeasure,
  time: TimeSignature,
): number[] {
  const steps =
    stepCounts(time, SIXTY_FOURTH).find((count) => count >= measure.length) ??
    measure.length
  const whole = measureTicks(time)
  return measure.map((_, index) => (index * whole) / steps)
}

// The events of a measure, which are rests, for a melody to be written over,
// the first of each slot carrying its chord and its syllable. `onCut` is called
// for a syllable with more letters than a score keeps, which is cut to those.
export function eventsOf(
  measure: SheetMeasure,
  time: TimeSignature,
  onCut: () => void,
): Event[] {
  const whole = measureTicks(time)
  const starts = slotStarts(measure, time)
  const onsets = withWordsLeadingIn(
    measure.flatMap((slot, index) =>
      slot.chord || slot.syllable ? [{ slot, start: starts[index] ?? 0 }] : [],
    ),
    measure.at(-1)?.leadIn,
    time,
  )
  const events = restsFor(0, onsets[0]?.start ?? whole, time)
  onsets.forEach(({ slot, start }, index) => {
    const end = onsets[index + 1]?.start ?? whole
    const [first, ...others] = restsFor(start, end - start, time)
    if (!first) return
    if (slot.chord) first.chordSymbol = slot.chord
    if (slot.syllable) {
      first.lyrics = lyricsWithin([{ verse: 1, ...slot.syllable }])
      if (first.lyrics[0]?.text !== slot.syllable.text) onCut()
    }
    events.push(first, ...others)
  })
  return events
}
