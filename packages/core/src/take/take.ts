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
import type { MeasureRef, Score, VoiceRef } from '../model.ts'
import { pitchFromMidi } from '../pitch.ts'
import { TICKS_PER_QUARTER } from '../ticks.ts'
import { takeBars, ticksPerSecond } from './bars.ts'
import { clearUnsure, markUnsure } from './unsure.ts'

// A note as it was played. Its times are seconds from the downbeat of
// the measure the take starts in.
export type PlayedNote = {
  midi: number
  start: number
  end: number
  // What heard it was not sure that it was played.
  isUnsure?: boolean
}

// A played note with its times in ticks.
type TakenNote = MidiNote & { isUnsure?: boolean }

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

// How long before the first beat a note may be struck and still be on it, in
// quarters: up to where it would be nearer to the place before.
export function mostEarly(grid: TakeGrid): number {
  return 1 / (2 * Math.min(...DIVISIONS[grid]))
}

// The take's notes with their times in ticks. One struck a moment before
// the first beat is on it. Any other struck during the count is not in the
// take, however long it is held.
function inTicks({ notes, tempo, grid }: Take): TakenNote[] {
  const perSecond = ticksPerSecond(tempo)
  const earliest = -mostEarly(grid) * TICKS_PER_QUARTER
  return notes
    .map((note) => ({
      ...note,
      start: note.start * perSecond,
      end: note.end * perSecond,
    }))
    .filter(
      ({ midi, start, end }) =>
        midi >= LOWEST_MIDI && start >= earliest && end > Math.max(0, start),
    )
    .map((note) => ({ ...note, start: Math.max(0, note.start) }))
}

// The notes of one line, which has one at a time: of those moved to the
// same place, the one that was played longest.
function oneAtEachPlace<Note extends PlacedNote>(
  played: MidiNote[],
  placed: Note[],
): Note[] {
  const longest = new Map<number, { note: Note; length: number }>()
  placed.forEach((note, index) => {
    const { start = 0, end = 0 } = played[index] ?? {}
    const length = end - start
    const known = longest.get(note.start)
    if (!known || length > known.length) {
      longest.set(note.start, { note, length })
    }
  })
  return [...longest.values()].map(({ note }) => note)
}

function lastEnd(notes: { end: number }[]): number {
  return notes.reduce((last, { end }) => Math.max(last, end), 0)
}

// Writes the notes of one staff as one voice, spelled in the key of the
// measure each starts in. What an earlier take was unsure of in the
// measures they sound in goes with its notes.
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
  const measures = chords.flatMap(({ start, end }) => {
    const first = barAt(bars, start)
    const count = barAt(bars, end - 1) - first + 1
    return Array.from({ length: count }, (_, index) => ({
      part: at.part,
      staff: at.staff,
      measure: at.measure + first + index,
    }))
  })
  return clearUnsure(writeChords(score, at, chords, bars), measures)
}

// Writes each staff's notes from the measure of `at` on, adding measures
// when the notes run past the last one. A staff with no notes is left as
// it is. A measure that an unsure note is written in is marked unsure. The
// notes are written where they sounded, under whatever octave line the
// staff has there.
function writeStaves(
  score: Score,
  take: Take,
  at: Omit<VoiceRef, 'staff'>,
  staves: { staff: number; notes: TakenNote[] }[],
  isLine = false,
): Score {
  const played = staves.flatMap(({ notes }) => notes)
  if (played.length === 0) return score
  // A note may be moved past the last barline, or made longer, but by
  // less than a quarter.
  const laid = takeBars(score, at.measure, lastEnd(played) + TICKS_PER_QUARTER)
  const placing = { divisions: DIVISIONS[take.grid], endsAreExact: false }
  const placed = staves.map(({ staff, notes }) => {
    const moved = placeNotes(notes, laid, placing)
    return {
      staff,
      notes: onOneKeyboard(isLine ? oneAtEachPlace(notes, moved) : moved),
    }
  })
  const end = lastEnd(placed.flatMap(({ notes }) => notes))
  const bars = laid.slice(0, barAt(laid, end - 1) + 1)
  const missing = at.measure + bars.length - score.measures.length
  const long =
    missing > 0 ? insertMeasures(score, score.measures.length, missing) : score
  const written = placed.reduce(
    (staffWritten, { staff, notes }) =>
      notes.length > 0
        ? writeStaff(staffWritten, { ...at, staff }, notes, bars)
        : staffWritten,
    long,
  )
  const unsure = placed.flatMap(({ staff, notes }) =>
    notes
      .filter(({ isUnsure }) => isUnsure)
      .map(({ start }): MeasureRef => ({
        part: at.part,
        staff,
        measure: at.measure + barAt(bars, start),
      })),
  )
  return unsure.length > 0 ? markUnsure(written, unsure, 'take') : written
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

// Writes a take of one line, which has no chords: where the grid brings
// two notes together, the longer is written.
export function writeLine(score: Score, take: Take, at: VoiceRef): Score {
  const staves = [{ staff: at.staff, notes: inTicks(take) }]
  return writeStaves(score, take, at, staves, true)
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
