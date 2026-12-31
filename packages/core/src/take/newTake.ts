// A new score made of a take alone, which nothing is written round yet.

import { produce } from 'immer'
import { restsFor } from '../fill.ts'
import { newScore } from '../measures.ts'
import type {
  Instrument,
  KeySignature,
  Score,
  TimeSignature,
} from '../model.ts'
import { performScore } from '../performance.ts'
import { measureTicks, TICKS_PER_QUARTER } from '../ticks.ts'
import { ticksPerSecond } from './bars.ts'
import { instrumentRange, type Range } from './range.ts'
import {
  writeLine,
  writeTake,
  writeTwoHands,
  type PlayedNote,
  type Take,
} from './take.ts'

const OCTAVE = 12
const FURTHEST_OCTAVES = 7

// What a new score is given besides the take.
export type TakeScore = {
  id: string
  title: string
  instrument: Instrument
  key: KeySignature
  time: TimeSignature
}

export type WrittenTake = {
  score: Score
  // How far the notes were moved to be on the instrument, in octaves up.
  octaves: number
  // How many notes are not written, since others were brought to their place.
  missing: number
  // How many are written shorter than they were held, since a staff has two
  // voices and a recorder plays one note at a time.
  shorter: number
  // The furthest that a note was moved to its place on the grid, in seconds.
  moved: number
}

// The octaves up that bring the most of the notes into a range, and of several
// the fewest.
export function octavesInto(
  { lowest, highest }: Range,
  notes: PlayedNote[],
): number {
  const outside = (octaves: number) =>
    notes.filter(({ midi }) => {
      const at = midi + octaves * OCTAVE
      return at < lowest || at > highest
    }).length
  return Array.from(
    { length: 2 * FURTHEST_OCTAVES + 1 },
    (_, index) => index - FURTHEST_OCTAVES,
  )
    .toSorted((a, b) => Math.abs(a) - Math.abs(b))
    .reduce((best, octaves) =>
      outside(octaves) < outside(best) ? octaves : best,
    )
}

// The empty score the take goes into, and the seconds from its first note place
// to the downbeat that the take counts from. Notes before that downbeat are in
// a pickup, and whole measures of nothing before the first note are left out.
function opening(
  take: Take,
  options: TakeScore,
): { score: Score; before: number } {
  const perSecond = ticksPerSecond(take.tempo)
  const step = TICKS_PER_QUARTER / (take.grid === 'sixteenth' ? 4 : 2)
  const whole = measureTicks(options.time)
  const first = Math.min(...take.notes.map(({ start }) => start)) * perSecond
  const place = Math.round(first / step) * step
  const measure = Math.floor(place / whole) * whole
  const length = measure + whole - place
  const isPickup = place < 0 && length < whole
  const score = newScore({ ...options, measures: isPickup ? 2 : 1 })
  const written = produce(score, (draft) => {
    const [opens] = draft.measures
    if (!opens) return
    opens.tempo = take.tempo
    if (!isPickup) return
    opens.pickup = true
    for (const staff of draft.parts.flatMap(({ staves }) => staves)) {
      for (const voice of staff.measures[0]?.voices ?? []) {
        voice.events = restsFor(whole - length, length, options.time)
      }
    }
  })
  return { score: written, before: -(isPickup ? place : measure) / perSecond }
}

// How far from where it was played the furthest note of a score is, going by
// the nearest of its pitch, in seconds.
function furthestMoved(score: Score, notes: PlayedNote[]): number {
  const played = Map.groupBy(notes, ({ midi }) => midi)
  return performScore(score).notes.reduce((furthest, { midi, start }) => {
    const moves = (played.get(midi) ?? []).map((note) =>
      Math.abs(note.start - start),
    )
    return moves.length > 0 ? Math.max(furthest, Math.min(...moves)) : furthest
  }, 0)
}

// Writes a take that has at least one note as a new score.
export function newTakeScore(take: Take, options: TakeScore): WrittenTake {
  const { score: empty, before } = opening(take, options)
  const [part] = empty.parts
  if (!part || take.notes.length === 0) {
    return { score: empty, octaves: 0, missing: 0, shorter: 0, moved: 0 }
  }
  const octaves = octavesInto(instrumentRange(part), take.notes)
  const notes = take.notes.map((note) => ({
    ...note,
    midi: note.midi + octaves * OCTAVE,
    start: note.start + before,
    end: note.end + before,
  }))
  const placed = { ...take, notes }
  const at = { part: 0, measure: 0, voice: 0 }
  let shorter = 0
  const writing = { onShorter: (count: number) => (shorter = count) }
  const write = {
    piano: () => writeTwoHands(empty, placed, at, writing),
    guitar: () => writeTake(empty, placed, { ...at, staff: 0 }, writing),
    recorder: () => writeLine(empty, placed, { ...at, staff: 0 }, writing),
  }
  const score = write[options.instrument]()
  return {
    score,
    octaves,
    missing: Math.max(0, notes.length - performScore(score).notes.length),
    shorter,
    moved: furthestMoved(score, notes),
  }
}
