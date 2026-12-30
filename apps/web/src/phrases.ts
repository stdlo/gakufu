// The notes that show a sound off, to hear it before it is chosen.

import type { Instrument, PerformedNote } from '@gakufu/core'
import type { Range } from '@gakufu/soundfont'

type PhraseNote = Pick<PerformedNote, 'start' | 'length' | 'midi' | 'slur'>

// A few notes that show each instrument's sounds off: for a piano a broken
// chord and then the chord, for a guitar its open strings one after
// another and left to ring, and for a recorder a run of notes, two of
// them slurred, and one held.
const PHRASES: Record<Instrument, PhraseNote[]> = {
  piano: [
    { start: 0, length: 0.25, midi: 60 },
    { start: 0.25, length: 0.25, midi: 64 },
    { start: 0.5, length: 0.25, midi: 67 },
    { start: 0.75, length: 0.25, midi: 72 },
    ...[48, 60, 64, 67].map((midi) => ({ start: 1, length: 1.5, midi })),
  ],
  guitar: [40, 45, 50, 55, 59, 64].map((midi, string) => ({
    start: string * 0.2,
    length: 2.6 - string * 0.2,
    midi,
  })),
  recorder: [
    { start: 0, length: 0.25, midi: 72 },
    { start: 0.25, length: 0.25, midi: 74 },
    {
      start: 0.5,
      length: 0.25,
      midi: 76,
      slur: { fromBefore: false, toNext: true },
    },
    {
      start: 0.75,
      length: 0.25,
      midi: 77,
      slur: { fromBefore: true, toNext: false },
    },
    { start: 1, length: 1.5, midi: 79 },
  ],
}

// The nearest octaves to move a phrase by, none first.
const OCTAVES = [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5]

// An instrument's phrase, for a sound with these keys moved by the octaves that
// put the most of its notes on them.
export function phraseOf(instrument: Instrument, keys?: Range): PhraseNote[] {
  const phrase = PHRASES[instrument]
  if (!keys) return phrase
  const movedBy = (octaves: number) =>
    phrase.map((note) => ({ ...note, midi: note.midi + octaves * 12 }))
  const outside = (octaves: number) =>
    movedBy(octaves).filter(({ midi }) => midi < keys.from || midi > keys.to)
      .length
  const nearest = OCTAVES.reduce((best, octaves) =>
    outside(octaves) < outside(best) ? octaves : best,
  )
  return movedBy(nearest)
}
