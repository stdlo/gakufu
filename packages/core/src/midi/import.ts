// A MIDI file into a score. MIDI says when each key is struck and let go and
// nothing of how that is written, so it is worked out, and the report says
// what is worth a look.

import { SCHEMA_VERSION, type Clef, type Part, type Score } from '../model.ts'
import {
  createReporter,
  type ImportReport,
  type Reporter,
} from '../musicxml/report.ts'
import { namesThatFit } from '../names.ts'
import { placePedals } from '../pedalPlaces.ts'
import { pitchFromMidi } from '../pitch.ts'
import { TICKS_PER_QUARTER } from '../ticks.ts'
import { restsFor } from '../fill.ts'
import {
  barAt,
  barKeys,
  barMetas,
  barTempos,
  layBars,
  type Bar,
} from './bars.ts'
import {
  areExact,
  EXACT,
  filePlacing,
  placeNotes,
  type PlacedNote,
} from './grid.ts'
import { onOneKeyboard } from './keyboard.ts'
import { writeChords } from './notate.ts'
import { planParts, type PartPlan } from './parts.ts'
import { MidiError, readMidi, type MidiFile, type MidiPedal } from './read.ts'
import { inTwoVoices } from './voices.ts'

// The measures of every staff together. The longest works for a full
// orchestra come to about half of this.
const MOST_STAFF_MEASURES = 50_000

// The model has no octave below C0, which is note 12 but is written as a B
// sharp in some keys.
export const LOWEST_MIDI = 13

// The file with every place in the model's ticks instead of its own, and
// only the notes the model has.
function fitToModel(file: MidiFile): MidiFile {
  const scale = TICKS_PER_QUARTER / file.ticksPerQuarter
  const move = <T extends { tick: number }>(one: T): T => ({
    ...one,
    tick: one.tick * scale,
  })
  return {
    ...file,
    ticksPerQuarter: TICKS_PER_QUARTER,
    lines: file.lines.map((line) => ({
      ...line,
      notes: line.notes
        .filter(({ midi }) => midi >= LOWEST_MIDI)
        .map(({ start, end, midi }) => ({
          start: start * scale,
          end: end * scale,
          midi,
        })),
      ...(line.pedals && {
        pedals: line.pedals.map(({ down, up }) => ({
          down: down * scale,
          up: up * scale,
        })),
      }),
    })),
    tempos: file.tempos.map(move),
    times: file.times.map(move),
    keys: file.keys.map(move),
    remarks: file.remarks.map(move),
  }
}

function reportTooLow(file: MidiFile, reporter: Reporter): void {
  const count = file.lines
    .flatMap(({ notes }) => notes)
    .filter(({ midi }) => midi < LOWEST_MIDI).length
  if (count > 0) reporter.dropped('Notes too low for any staff', 0, count)
}

type PlacedPart = {
  part: Part
  staves: { clef: Clef; notes: PlacedNote[] }[]
  pedals: MidiPedal[]
}

function notesOf(parts: PlacedPart[]): PlacedNote[] {
  return parts.flatMap(({ staves }) => staves.flatMap(({ notes }) => notes))
}

function lastEnd(notes: { end: number }[]): number {
  return notes.reduce((last, { end }) => Math.max(last, end), 0)
}

// Moves every note to a place it can be written at.
function placeParts(
  plans: PartPlan[],
  bars: Bar[],
  reporter: Reporter,
): PlacedPart[] {
  const played = plans.flatMap(({ staves }) =>
    staves.flatMap(({ notes }) => notes),
  )
  const starts = played.map(({ start }) => start)
  const ends = played.map(({ end }) => end)
  const exact = {
    starts: areExact(starts, bars),
    ends: areExact(ends, bars),
  }
  // Two notes the file has apart may have been moved to one place.
  const onMerged = (gone: PlacedNote, kept: PlacedNote) => {
    if (gone.played === kept.played) return
    reporter.dropped(
      'Notes repeated too fast to write apart',
      barAt(bars, gone.start),
    )
  }
  const parts = plans.map(({ part, staves, pedals }) => ({
    part,
    pedals,
    staves: staves.map(({ clef, notes }) => ({
      clef,
      notes: onOneKeyboard(
        placeNotes(notes, bars, filePlacing(exact)),
        onMerged,
      ),
    })),
  }))
  reportMoves(notesOf(parts), bars, exact, reporter)
  return parts
}

function reportMoves(
  notes: PlacedNote[],
  bars: Bar[],
  exact: { starts: boolean; ends: boolean },
  reporter: Reporter,
): void {
  const moves = notes
    .map(({ start, played }) => ({ start, by: Math.abs(start - played) }))
    .filter(({ by }) => by > EXACT)
  if (moves.length > 0) {
    const furthest = moves.reduce((most, { by }) => Math.max(most, by), 0)
    const first = moves.reduce(
      (least, { start }) => Math.min(least, start),
      Infinity,
    )
    const percent = Math.round((furthest / TICKS_PER_QUARTER) * 100)
    reporter.changed(
      `Notes moved to the nearest ${exact.starts ? 'thirty-second' : 'sixteenth'} ` +
        `or triplet, up to ${percent}% of a quarter`,
      barAt(bars, first),
      moves.length,
    )
  }
  if (!exact.ends) {
    reporter.changed(
      'Note lengths, which the file does not give exactly, rounded',
      0,
      notes.length,
    )
  }
}

// A score of rests with the parts and measures of the file. A MIDI file
// says only what sounds, so its staves have no octave lines.
function emptyScore(
  file: MidiFile,
  id: string,
  parts: PlacedPart[],
  bars: Bar[],
  reporter: Reporter,
): Score {
  const midis = notesOf(parts).map(({ midi }) => midi)
  return {
    id,
    schemaVersion: SCHEMA_VERSION,
    ...namesThatFit({ title: file.title ?? '' }, reporter),
    parts: parts.map(({ part, staves }) => ({
      ...part,
      staves: staves.map(({ clef }) => ({
        measures: bars.map(({ start, end, time }) => ({
          clef,
          voices: [{ events: restsFor(0, end - start, time) }],
        })),
      })),
    })),
    measures: barMetas(
      bars,
      barTempos(bars, file.tempos, reporter),
      barKeys(bars, file.keys, midis, reporter),
    ),
  }
}

// Writes the notes of one staff, spelled in the key of the measure each
// starts in.
function writeStaff(
  score: Score,
  ref: { part: number; staff: number },
  notes: PlacedNote[],
  bars: Bar[],
  reporter: Reporter,
): Score {
  const voices = inTwoVoices(notes, ({ start }) =>
    reporter.changed(
      'Notes of a third voice, made longer or shorter to fit in two',
      barAt(bars, start),
    ),
  )
  return voices.reduce((written, chords, voice) => {
    const spelled = chords.map(({ start, end, midis }) => {
      const meta = score.measures[barAt(bars, start)]
      const key = meta?.key ?? { fifths: 0, mode: 'major' }
      return {
        start,
        end,
        notes: midis.map((midi) => pitchFromMidi(midi, key)),
      }
    })
    const at = { ...ref, measure: 0, voice }
    return writeChords(written, at, spelled, bars).score
  }, score)
}

export function importMidi(
  bytes: Uint8Array,
  id: string,
): { score: Score; report: ImportReport } {
  const read = readMidi(bytes)
  const file = fitToModel(read)
  const reporter = createReporter()
  const plans = planParts(file.lines, reporter)
  const played = plans.flatMap(({ staves }) =>
    staves.flatMap(({ notes }) => notes),
  )
  if (played.length === 0) {
    throw new MidiError('The MIDI file has no notes that can be written.')
  }
  reportTooLow(read, reporter)

  // A note may be moved past the last barline, or made longer, but by less
  // than a quarter.
  const laid = layBars(
    file.times,
    {
      from: played.reduce(
        (first, { start }) => Math.min(first, start),
        Infinity,
      ),
      to: lastEnd(played) + TICKS_PER_QUARTER,
    },
    reporter,
  )
  for (const { what, outcome, count, tick } of file.remarks) {
    reporter[outcome](what, barAt(laid, tick), count)
  }
  const parts = placeParts(plans, laid, reporter)
  const bars = laid.slice(0, barAt(laid, lastEnd(notesOf(parts)) - 1) + 1)
  const staves = parts.reduce((sum, part) => sum + part.staves.length, 0)
  if (staves * bars.length > MOST_STAFF_MEASURES) {
    throw new MidiError(
      `The MIDI file is too large to import: ${staves} staves of ` +
        `${bars.length} measures.`,
    )
  }

  let score = emptyScore(file, id, parts, bars, reporter)
  parts.forEach((part, partIndex) => {
    part.staves.forEach(({ notes }, staff) => {
      const ref = { part: partIndex, staff }
      score = writeStaff(score, ref, notes, bars, reporter)
    })
    const starts = bars.map(({ start }) => start)
    score = placePedals(score, partIndex, part.pedals, starts, ({ down }) =>
      reporter.dropped(
        'Pedal marks too short to write on a note',
        barAt(bars, down),
      ),
    )
  })
  return { score, report: reporter.report }
}
