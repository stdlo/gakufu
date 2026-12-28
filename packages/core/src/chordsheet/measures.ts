// The measures of a chord sheet. It has no bar lines and no note lengths,
// so both are a guess: a chord lasts a measure, with the words up to the
// next chord spread evenly over it.

import type { Event, Lyric, TimeSignature } from '../model.ts'
import {
  beatOf,
  durationTicks,
  measureTicks,
  TICKS_PER_QUARTER,
} from '../ticks.ts'
import { restsFor } from '../write.ts'
import type { Mark } from '../tab/chordLine.ts'
import type { Slot, Syllable } from './slots.ts'

// A measure as the slots that share it, each an even step after the one
// before. An empty slot is a step on which what came before goes on.
export type SheetMeasure = Slot[]

// Into how many even steps a measure may be cut, fewest first: a whole
// measure, its halves, its beats, and the parts of a beat down to an eighth
// note. In 4/4 that is 1, 2, 4, and 8, and in 6/8 it is 1, 2, and 6.
function stepCounts(time: TimeSignature): number[] {
  const whole = measureTicks(time)
  const beat = durationTicks(beatOf(time))
  const inBeat = [2, 1, 0.5]
    .map((quarters) => quarters * TICKS_PER_QUARTER)
    .filter((length) => length < beat && beat % length === 0)
  const lengths = [
    whole,
    ...((whole / beat) % 2 === 0 ? [whole / 2] : []),
    beat,
    ...inBeat,
  ]
  return [...new Set(lengths.map((length) => whole / length))]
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
// none between them share a measure, a beat each at the least. More
// syllables than a measure has eighth notes go on in the next. Chords
// with no words at all have a measure each.
export function measuresOfLine(
  slots: Slot[],
  time: TimeSignature,
): SheetMeasure[] {
  if (!slots.some(({ syllable }) => syllable)) {
    return slots.map((slot) => [slot])
  }
  const most = stepCounts(time).at(-1) ?? 1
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
  for (const group of groups) {
    const [only] = group
    const isRun = group.length === 1 && only?.chord !== undefined
    const last = sharing.at(-1)
    if (isRun && only && last?.isRun) last.slots.push(only)
    else sharing.push({ slots: group, isRun })
  }
  return sharing.flatMap((shared) =>
    evenly(shared.slots, shared.isRun ? beats : most),
  )
}

// The measures of a line of chords alone. Without bar lines every chord
// has a measure. With them, what stands between two is a measure: its
// chords, each "." or "/" a step on which the chord before goes on, or the
// measure before once more for a "%".
export function measuresOfChords(
  marks: Mark[],
  time: TimeSignature,
  before: SheetMeasure | undefined,
): { measures: SheetMeasure[]; again: number } {
  const most = stepCounts(time).at(-1) ?? 1
  const hasBars = marks.some(({ kind }) => kind === 'bar')
  const measures: SheetMeasure[] = []
  let again = 0
  let open: SheetMeasure = []
  let isAgain = false
  const close = () => {
    const last = measures.at(-1) ?? before
    if (open.some(({ chord }) => chord)) {
      for (const measure of evenly(open, most)) measures.push(measure)
    } else if (isAgain && last) {
      measures.push(last.map(({ chord }) => (chord ? { chord } : {})))
      again += 1
    }
    open = []
    isAgain = false
  }
  for (const mark of marks) {
    if (mark.kind === 'chord') open.push({ chord: mark.name })
    else if (mark.kind === 'beat' && hasBars) open.push({})
    else if (mark.kind === 'again') isAgain = true
    if (mark.kind === 'bar' || !hasBars) close()
  }
  close()
  return { measures, again }
}

function lyricOf({ text, hyphenAfter }: Syllable): Lyric {
  return hyphenAfter ? { verse: 1, text, hyphenAfter } : { verse: 1, text }
}

// A measure of rests for the melody to be written over, the first rest of
// each slot carrying its chord and its syllable.
export function eventsOf(measure: SheetMeasure, time: TimeSignature): Event[] {
  const whole = measureTicks(time)
  const steps =
    stepCounts(time).find((count) => count >= measure.length) ?? measure.length
  const filled = measure.flatMap((slot, index) =>
    slot.chord || slot.syllable
      ? [{ slot, start: (index * whole) / steps }]
      : [],
  )
  const events = restsFor(0, filled[0]?.start ?? whole, time)
  filled.forEach(({ slot, start }, index) => {
    const end = filled[index + 1]?.start ?? whole
    const [first, ...others] = restsFor(start, end - start, time)
    if (!first) return
    if (slot.chord) first.chordSymbol = slot.chord
    if (slot.syllable) first.lyrics = [lyricOf(slot.syllable)]
    events.push(first, ...others)
  })
  return events
}
