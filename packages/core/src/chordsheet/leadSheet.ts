// Lines of words and chords into a lead sheet: the chord names and the words
// over rests, where a melody is to be written, and under it slashes in the
// rhythm the song is strummed in, where it says one. A slash plays the chord
// named over it, so the names are written once and the page stays clear for the
// melody.

import { produce } from 'immer'
import { LONGEST_TEXT, MOST } from '../fileValues.ts'
import { asSecondVoice } from '../fill.ts'
import { newScore } from '../measures.ts'
import type { Bar } from '../midi/bars.ts'
import { writeChords } from '../midi/notate.ts'
import {
  isRest,
  isTiedOn,
  type Event,
  type KeySignature,
  type Note,
  type Score,
  type TimeSignature,
} from '../model.ts'
import {
  createReporter,
  LETTERS_PAST_LONGEST,
  type ImportReport,
} from '../musicxml/report.ts'
import { DEFAULT_TEMPO } from '../pace.ts'
import { isNoChord } from '../tab/chordLine.ts'
import type { Guitar } from '../tab/music.ts'
import { TabError } from '../tab/systems.ts'
import { semitonesAboveNames } from '../tab/tuning.ts'
import { eventStarts, measureTicks } from '../ticks.ts'
import type { ChordTones } from './holds.ts'
import { fittingKey } from './key.ts'
import type { SheetLine } from './lines.ts'
import { eventsOf } from './measures.ts'
import { chordsOf, readSheet, type Sheet } from './music.ts'
import {
  struckIn,
  strumsOver,
  timedChords,
  type StrumRhythm,
} from './timing.ts'

// What happens at a step of the rhythm: the chord is struck, or struck harder,
// or it is stopped.
export type Step = 'struck' | 'accented' | 'stopped'

// A part of the song from its first line to its last, once through.
export type Stretch = {
  name?: string | undefined
  lines: SheetLine[]
  rhythm?: StrumRhythm<Step> | undefined
  // Quarter notes a minute, where the song says it.
  tempo?: number | undefined
}

export type LeadSheet = {
  id: string
  title: string
  composer?: string | undefined
  // As it sounds. Without it the one that fits the chords is taken.
  key?: KeySignature | undefined
  time: TimeSignature
  guitar: Guitar
  stretches: Stretch[]
}

// The measures of one stretch.
type Laid = Sheet & Pick<Stretch, 'name' | 'rhythm' | 'tempo'>

// As many measures as a Gakufu file may hold.
const MOST_MEASURES = 10_000

// More strums than this are hours of music, and take long to write.
const MOST_STRUMS = 50_000

// Any note: a length is written as a note is, and then made a slash.
const NOTE: Note = { step: 'B', alter: 0, octave: 4 }

function slashFor(event: Event, isAccented: boolean): Event {
  if (isRest(event)) return event
  return {
    ...event,
    notes: [],
    slash: 'rhythm',
    ...(isTiedOn(event) && { slashTied: true }),
    ...(isAccented && { articulations: ['accent'] }),
  }
}

// Writes a slash for each strum of every stretch that has a rhythm into the
// second voice. Nothing is struck at "N.C.".
function writeStrums(score: Score, laid: Laid[], time: TimeSignature): Score {
  const whole = measureTicks(time)
  let strums = 0
  for (const { measures, rhythm } of laid) {
    const inMeasure = rhythm ? whole / rhythm.ticks : 0
    strums += measures.length * inMeasure
    if (inMeasure > MOST.events || strums > MOST_STRUMS) {
      throw new TabError('The song has too many strums for a score.')
    }
  }
  const chords = laid.flatMap(({ first, measures }) =>
    timedChords(measures, time).map(({ start, name }) => ({
      start: first * whole + start,
      name,
    })),
  )
  const struck = laid.flatMap(({ first, measures, rhythm }) => {
    if (!rhythm) return []
    const stretch = {
      start: first * whole,
      end: (first + measures.length) * whole,
    }
    return strumsOver(rhythm, stretch, time).flatMap((strum) =>
      strum.step === 'stopped'
        ? []
        : struckIn(strum, chords)
            .filter(({ chord }) => !isNoChord(chord.name))
            .map(({ start, end }, index) => ({
              start,
              end,
              isAccented: strum.step === 'accented' && index === 0,
            })),
    )
  })
  const bars = score.measures.map((_, index): Bar => ({
    start: index * whole,
    end: (index + 1) * whole,
    time,
  }))
  const { score: written } = writeChords(
    score,
    { part: 0, staff: 0, measure: 0, voice: 1 },
    struck.map(({ start, end }) => ({ start, end, notes: [NOTE] })),
    bars,
  )
  const accents = new Set(
    struck.flatMap(({ isAccented, start }) => (isAccented ? [start] : [])),
  )
  return produce(written, ({ parts: [part] }) => {
    part?.staves[0]?.measures.forEach(({ voices: [, voice] }, measure) => {
      if (!voice) return
      const starts = eventStarts(voice)
      voice.events = asSecondVoice(voice.events).map((event, index) =>
        slashFor(event, accents.has(measure * whole + (starts[index] ?? 0))),
      )
    })
  })
}

// A score for guitar with the words and the chord names of a song, and rests
// for its melody. Its measures are a guess, as those of any chord sheet are.
export function writeLeadSheet(
  sheet: LeadSheet,
  chordTones: ChordTones,
): { score: Score; report: ImportReport } {
  const { id, title, composer, time, guitar } = sheet
  const reporter = createReporter()
  const laid: Laid[] = []
  let count = 0
  for (const { name, lines, rhythm, tempo } of sheet.stretches) {
    const read = readSheet(
      lines,
      count,
      time,
      (chord) => chordTones(chord) !== undefined,
      reporter,
    )
    laid.push({ ...read, name, rhythm, tempo })
    count += read.measures.length
    if (count > MOST_MEASURES) {
      throw new TabError(
        `The song is too long for a score: over ${MOST_MEASURES} measures.`,
      )
    }
  }
  if (count === 0) throw new TabError('No words and no chords to write.')

  const names = laid.flatMap(chordsOf)
  const key =
    sheet.key ??
    fittingKey(
      [],
      names.flatMap((name) => chordTones(name) ?? []),
      semitonesAboveNames(guitar),
    )
  const empty = newScore({
    id,
    title,
    instrument: 'guitar',
    key,
    time,
    measures: count,
  })
  if (composer) empty.composer = composer
  const named = produce(empty, ({ measures, parts: [part] }) => {
    if (part) {
      part.tuning = guitar.tuning
      if (guitar.capo > 0) part.capo = guitar.capo
    }
    let before: number | undefined
    for (const { first, name, tempo, measures: written } of laid) {
      const meta = measures[first]
      if (written.length > 0 && tempo !== before) {
        // One that says none is played at the tempo of a score that says none.
        if (meta) meta.tempo = tempo ?? DEFAULT_TEMPO
        before = tempo
      }
      if (meta && name && written.length > 0) {
        if (name.length <= LONGEST_TEXT.rehearsal) meta.rehearsal = name
        else reporter.dropped(`Section name “${name}”: too long`, first)
      }
      written.forEach((slots, index) => {
        const measure = part?.staves[0]?.measures[first + index]
        if (!measure) return
        const events = eventsOf(slots, time, () =>
          reporter.dropped(LETTERS_PAST_LONGEST, first + index),
        )
        measure.voices = [{ events }]
      })
    }
  })
  return {
    score: laid.some(({ rhythm }) => rhythm !== undefined)
      ? writeStrums(named, laid, time)
      : named,
    report: reporter.report,
  }
}
