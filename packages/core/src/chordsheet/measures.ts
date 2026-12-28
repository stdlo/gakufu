// The measures of a chord sheet. It has no note lengths and seldom a bar
// line, so both are a guess: a chord lasts a measure, with the words up to
// the next chord. Where it has bar lines, they are
// its measures.

import type { Event, Lyric, Note, TimeSignature } from '../model.ts'
import {
  beatOf,
  durationTicks,
  measureTicks,
  splitNote,
  TICKS_PER_QUARTER,
} from '../ticks.ts'
import { restsFor } from '../fill.ts'
import { tiedPieces } from '../write.ts'
import type { Mark } from '../tab/chordLine.ts'
import type { Above } from '../tab/words.ts'
import type { Strums } from './strums.ts'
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

// The measures of a line of words with its chords. Each chord has a
// measure, with the syllables up to the next chord, and words before the
// first chord have one. Chords that follow each other with a syllable or
// none between them share a measure, a beat each at the least, but for a
// chord named twice in a row, which is one held for two measures. More
// syllables than a measure has eighth notes go on in the next. Chords
// with no words at all have a measure each, and so has every chord of a line
// that is a phrase.
export function measuresOfLine(
  slots: Slot[],
  time: TimeSignature,
  isPhrase: boolean,
): SheetMeasure[] {
  if (!slots.some(({ syllable }) => syllable)) {
    return slots.map((slot) => [slot])
  }
  const most = mostSlots(time, EIGHTH)
  const beats = measureTicks(time) / durationTicks(beatOf(time))
  // Each chord with the syllables up to the next chord.
  const groups: Slot[][] = []
  for (const slot of slots) {
    const last = groups.at(-1)
    if (last && !slot.chord) last.push(slot)
    else groups.push([slot])
  }
  // What shares measures: such a group, or a run of chords that each have
  // one syllable or none.
  const sharing: { slots: Slot[]; isRun: boolean }[] = []
  const chordOf = (index: number) => groups[index]?.[0]?.chord
  for (const [index, group] of groups.entries()) {
    const [only] = group
    const chord = chordOf(index)
    const isHeld = chord === chordOf(index - 1) || chord === chordOf(index + 1)
    const isRun =
      group.length === 1 && chord !== undefined && !isHeld && !isPhrase
    const last = sharing.at(-1)
    if (isRun && only && last?.isRun) last.slots.push(only)
    else sharing.push({ slots: group, isRun })
  }
  return sharing.flatMap((shared) =>
    evenly(shared.slots, shared.isRun ? beats : most),
  )
}

// The most words before a line's first chord that lead into it.
const MOST_LEADING_IN = 3

// How many words at the start of a line lead into its first chord, and so are
// sung at the end of the measure before: up to three, where that measure has
// room for them.
export function wordsLeadingIn(
  slots: Slot[],
  before: SheetMeasure,
  time: TimeSignature,
): number {
  const words = slots.findIndex(({ chord }) => chord !== undefined)
  const hasRoom = before.length + words <= mostSlots(time, EIGHTH)
  return words > 0 && words <= MOST_LEADING_IN && hasRoom ? words : 0
}

// A line's measures with these of its chords, counted from 0, held for one
// more. A chord that shares its measure, or goes on into another already, is
// left as it is.
export function withHeld(
  measures: SheetMeasure[],
  held: number[],
): SheetMeasure[] {
  let chords = 0
  return measures.flatMap((measure, index) => {
    const names = measure.flatMap(({ chord }) => chord ?? [])
    chords += names.length
    const [chord] = names
    const next = measures[index + 1]
    const isLast = next === undefined || next.some((slot) => slot.chord)
    return names.length === 1 && isLast && held.includes(chords - 1)
      ? [measure, [{ chord }]]
      : [measure]
  })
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
  return measure.map(({ chord }) => (chord ? { chord } : {}))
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
    const slots = under.length > 0 ? slotsUnder(chords, under) : alone
    for (const measure of measuresOfBar(slots, time)) measures.push(measure)
  })
  return measures
}

function lyricOf({ text, hyphenAfter }: Syllable): Lyric {
  return hyphenAfter ? { verse: 1, text, hyphenAfter } : { verse: 1, text }
}

// Each slot with the notes of the chord that sounds there, which goes on
// until the next. A chord with no notes is silent.
export function strummed(
  measures: SheetMeasure[],
  strums: Strums,
): SheetMeasure[] {
  let strum: Note[] | undefined
  return measures.map((measure) =>
    measure.map((slot) => {
      if (slot.chord) strum = strums.get(slot.chord)
      return strum ? { ...slot, strum } : slot
    }),
  )
}

// What starts at one place of a measure.
type Onset = { slot: Slot; start: number }

// A slot with a syllable more after those it has.
function withSyllable(slot: Slot, { text, hyphenAfter }: Syllable): Slot {
  const { syllable: before } = slot
  const joint = before?.hyphenAfter ? '-' : ' '
  const all = before ? before.text + joint + text : text
  return { ...slot, syllable: { text: all, hyphenAfter } }
}

// One strum for each chord, held until the next, with all the syllables up to
// there under it. Syllables with nothing strummed keep places of their own.
function heldStrums(onsets: Onset[]): Onset[] {
  const held: Onset[] = []
  for (const onset of onsets) {
    const last = held.at(-1)
    const { chord, syllable, strum } = onset.slot
    if (last?.slot.strum && strum && !chord) {
      if (syllable) last.slot = withSyllable(last.slot, syllable)
    } else held.push({ ...onset })
  }
  return held
}

// A span of a measure as a strum held for all of it, or as rests.
function strumOrRests(
  strum: Note[] | undefined,
  start: number,
  length: number,
  time: TimeSignature,
): Event[] {
  if (!strum) return restsFor(start, length, time)
  const { durations } = splitNote(start, length, time)
  const [duration] = durations
  return duration
    ? tiedPieces({ duration, notes: strum }, durations, true, true)
    : []
}

// The events of a measure. Where nothing is strummed they are rests, for a
// melody to be written over, the first of each slot carrying its chord and
// its syllable.
export function eventsOf(measure: SheetMeasure, time: TimeSignature): Event[] {
  const whole = measureTicks(time)
  const steps =
    stepCounts(time, SIXTY_FOURTH).find((count) => count >= measure.length) ??
    measure.length
  const onsets = heldStrums(
    measure.flatMap((slot, index) =>
      slot.chord || slot.syllable || (index === 0 && slot.strum)
        ? [{ slot, start: (index * whole) / steps }]
        : [],
    ),
  )
  const events = restsFor(0, onsets[0]?.start ?? whole, time)
  onsets.forEach(({ slot, start }, index) => {
    const end = onsets[index + 1]?.start ?? whole
    const [first, ...others] = strumOrRests(
      slot.strum,
      start,
      end - start,
      time,
    )
    if (!first) return
    if (slot.chord) first.chordSymbol = slot.chord
    if (slot.syllable) first.lyrics = [lyricOf(slot.syllable)]
    events.push(first, ...others)
  })
  return events
}
