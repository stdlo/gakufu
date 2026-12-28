// A take: what was played to a click, as notes with their times in
// seconds. It goes into the score the way a MIDI file does: each note is
// moved to a place on a grid, and the measures are filled with note
// values, ties, and rests.

import { insertMeasures } from '../measures.ts'
import { barAt, type Bar } from '../midi/bars.ts'
import { placeNotes, type PlacedNote } from '../midi/grid.ts'
import { LOWEST_MIDI } from '../midi/import.ts'
import { onOneKeyboard } from '../midi/keyboard.ts'
import { writeChords } from '../midi/notate.ts'
import { splitHands } from '../midi/parts.ts'
import type { MidiNote } from '../midi/read.ts'
import { inOneVoice } from '../midi/voices.ts'
import type { Score, VoiceRef } from '../model.ts'
import { pitchFromMidi } from '../pitch.ts'
import { TICKS_PER_QUARTER } from '../ticks.ts'
import { takeBars, ticksPerSecond } from './bars.ts'

// A note as it was played. Its times are seconds from the downbeat of
// the measure the take starts in.
export type PlayedNote = { midi: number; start: number; end: number }

// The shortest note a take is written in: an eighth, a sixteenth, or an
// eighth of a triplet beside plain eighths.
export type TakeGrid = 'eighth' | 'sixteenth' | 'triplet'

export const TAKE_GRIDS: TakeGrid[] = ['eighth', 'sixteenth', 'triplet']

export type Take = {
  notes: PlayedNote[]
  // The tempo of the click it was played to, in quarter notes a minute.
  tempo: number
  grid: TakeGrid
}

// The numbers of parts each grid divides a quarter into.
const DIVISIONS: Record<TakeGrid, number[]> = {
  eighth: [2],
  sixteenth: [4],
  triplet: [2, 3],
}

// The take's notes with their times in ticks. One struck a moment before
// the first beat is on it, and one let go before it is not in the take.
function inTicks({ notes, tempo }: Take): MidiNote[] {
  const perSecond = ticksPerSecond(tempo)
  return notes
    .filter(
      ({ midi, start, end }) => midi >= LOWEST_MIDI && end > 0 && end > start,
    )
    .map(({ midi, start, end }) => ({
      midi,
      start: Math.max(0, start) * perSecond,
      end: end * perSecond,
    }))
}

function lastEnd(notes: { end: number }[]): number {
  return notes.reduce((last, { end }) => Math.max(last, end), 0)
}

// Writes the notes of one staff as one voice, spelled in the key of the
// measure each starts in.
function writeStaff(
  score: Score,
  at: VoiceRef,
  notes: PlacedNote[],
  bars: Bar[],
): Score {
  const chords = inOneVoice(notes).map(({ start, end, midis }) => {
    const meta = score.measures[at.measure + barAt(bars, start)]
    const key = meta?.key ?? { fifths: 0, mode: 'major' }
    return { start, end, notes: midis.map((midi) => pitchFromMidi(midi, key)) }
  })
  return writeChords(score, at, chords, bars)
}

// Writes each staff's notes from the measure of `at` on, adding measures
// when the notes run past the last one. A staff with no notes is left as
// it is.
function writeStaves(
  score: Score,
  take: Take,
  at: Omit<VoiceRef, 'staff'>,
  staves: { staff: number; notes: MidiNote[] }[],
): Score {
  const played = staves.flatMap(({ notes }) => notes)
  if (played.length === 0) return score
  // A note may be moved past the last barline, or made longer, but by
  // less than a quarter.
  const laid = takeBars(score, at.measure, lastEnd(played) + TICKS_PER_QUARTER)
  const placing = { divisions: DIVISIONS[take.grid], endsAreExact: false }
  const placed = staves.map(({ staff, notes }) => ({
    staff,
    notes: onOneKeyboard(placeNotes(notes, laid, placing)),
  }))
  const end = lastEnd(placed.flatMap(({ notes }) => notes))
  const bars = laid.slice(0, barAt(laid, end - 1) + 1)
  const missing = at.measure + bars.length - score.measures.length
  const long =
    missing > 0 ? insertMeasures(score, score.measures.length, missing) : score
  return placed.reduce(
    (written, { staff, notes }) =>
      notes.length > 0
        ? writeStaff(written, { ...at, staff }, notes, bars)
        : written,
    long,
  )
}

// Writes a take into one voice of one staff, from the measure of `at` on.
// A measure in which a note of the take sounds is written anew, and one
// with none is left as it was. Throws `WriteRefused`, leaving the score
// as it was, when the notes can't go in over what is written there.
export function writeTake(score: Score, take: Take, at: VoiceRef): Score {
  return writeStaves(score, take, at, [
    { staff: at.staff, notes: inTicks(take) },
  ])
}

// Writes a take played with both hands into the two staves of a piano
// part, split between them, in the same voice of each.
export function writeTwoHands(
  score: Score,
  take: Take,
  at: Omit<VoiceRef, 'staff'>,
): Score {
  const [upper, lower] = splitHands(inTicks(take))
  return writeStaves(score, take, at, [
    { staff: 0, notes: upper },
    { staff: 1, notes: lower },
  ])
}
