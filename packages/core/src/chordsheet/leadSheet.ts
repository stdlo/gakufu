// Lines of words and chords into a lead sheet: the chord names and the words
// over rests, where a melody is to be written, and the chords strummed in a
// second voice where the song says in what rhythm.

import { produce } from 'immer'
import { LONGEST_TEXT } from '../fileValues.ts'
import { asSecondVoice } from '../fill.ts'
import { newScore } from '../measures.ts'
import { barAt, type Bar } from '../midi/bars.ts'
import { writeChords, type WrittenChord } from '../midi/notate.ts'
import type { KeySignature, Score, TimeSignature } from '../model.ts'
import {
  createReporter,
  LETTERS_PAST_LONGEST,
  type ImportReport,
} from '../musicxml/report.ts'
import type { Guitar } from '../tab/music.ts'
import { TabError } from '../tab/systems.ts'
import { semitonesAboveNames } from '../tab/tuning.ts'
import { markUnsure } from '../take/unsure.ts'
import { eventStarts, measureTicks } from '../ticks.ts'
import { reportHeld } from './guesses.ts'
import type { ChordTones } from './holds.ts'
import { fittingKey } from './key.ts'
import type { SheetLine } from './lines.ts'
import { eventsOf } from './measures.ts'
import { chordsOf, readSheet, type Sheet } from './music.ts'
import type { GivenShape } from './shapes.ts'
import { chooseStrums, inKey, type ChordShapes, type Strums } from './strums.ts'

// What happens at a step of a rhythm: the chord is struck, or struck harder,
// what sounds goes on, or it is stopped.
export type Step = 'struck' | 'accented' | 'ringing' | 'stopped'

// Even steps, played round and round from the start of a stretch.
export type StrumRhythm = { steps: Step[]; ticks: number }

// A part of the song from its first line to its last, once through.
export type Stretch = {
  name?: string | undefined
  lines: SheetLine[]
  rhythm?: StrumRhythm | undefined
}

export type LeadSheet = {
  id: string
  title: string
  composer?: string | undefined
  // As it sounds. Without it the one that fits the chords is taken.
  key?: KeySignature | undefined
  time: TimeSignature
  tempo?: number | undefined
  guitar: Guitar
  stretches: Stretch[]
  shapes: GivenShape[]
}

// The measures of one stretch.
type Laid = Sheet & Pick<Stretch, 'name' | 'rhythm'>

// As many measures as a Gakufu file may hold.
const MOST_MEASURES = 10_000

// A strum, from the tick it is struck at to the one it sounds until.
type Strum = { start: number; end: number; isAccented: boolean }

// The strums of a rhythm played over a stretch of measures. One that neither
// fills whole measures nor goes evenly into one starts again with each.
function strumsOver(
  { steps, ticks }: StrumRhythm,
  { start: from, end }: { start: number; end: number },
  whole: number,
): Strum[] {
  const length = steps.length * ticks
  const isEven = length % whole === 0 || whole % length === 0
  const round = isEven ? length : whole
  const inRound = Array.from({ length: Math.ceil(round / ticks) }, (_, at) => ({
    step: steps[at % steps.length],
    start: at * ticks,
  })).filter(({ step }) => step !== 'ringing')
  const rounds = Array.from(
    { length: Math.ceil((end - from) / round) },
    (_, index) => from + index * round,
  )
  const changes = rounds
    .flatMap((at) =>
      inRound.map(({ step, start }) => ({ step, start: at + start })),
    )
    .filter(({ start }) => start < end)
  return changes.flatMap(({ step, start }, index) =>
    step === 'stopped'
      ? []
      : [
          {
            start,
            end: changes[index + 1]?.start ?? end,
            isAccented: step === 'accented',
          },
        ],
  )
}

type Named = { start: number; name: string }

// The chord names of the first voice, each at its tick of the score.
function namesIn(score: Score, whole: number): Named[] {
  return (score.parts[0]?.staves[0]?.measures ?? []).flatMap(
    ({ voices: [voice] }, measure) => {
      if (!voice) return []
      const starts = eventStarts(voice)
      return voice.events.flatMap(({ chordSymbol: name }, event) =>
        name ? [{ start: measure * whole + (starts[event] ?? 0), name }] : [],
      )
    },
  )
}

// A strum as chords: in the chord that is on as it is struck, and struck once
// more where the chord changes while it sounds.
function chordsStruck(
  strum: Strum,
  names: Named[],
  strums: Strums,
): WrittenChord[] {
  const chords: WrittenChord[] = []
  for (let at = barAt(names, strum.start); at < names.length; at += 1) {
    const { start = 0, name = '' } = names[at] ?? {}
    if (start >= strum.end) break
    const end = Math.min(names[at + 1]?.start ?? Infinity, strum.end)
    const notes = strums.get(name)
    if (notes) chords.push({ start: Math.max(start, strum.start), end, notes })
  }
  return chords
}

// Writes the strums of every stretch that has a rhythm into the second voice.
function writeStrums(
  score: Score,
  laid: Laid[],
  strums: Strums,
  time: TimeSignature,
): Score {
  const whole = measureTicks(time)
  const names = namesIn(score, whole)
  const played = laid.flatMap(({ first, measures, rhythm }) => {
    if (!rhythm) return []
    const stretch = {
      start: first * whole,
      end: (first + measures.length) * whole,
    }
    return strumsOver(rhythm, stretch, whole).map((strum) => ({
      isAccented: strum.isAccented,
      chords: chordsStruck(strum, names, strums),
    }))
  })
  const bars = score.measures.map((_, index): Bar => ({
    start: index * whole,
    end: (index + 1) * whole,
    time,
  }))
  const chords = played.flatMap((one) => one.chords)
  const at = { part: 0, staff: 0, measure: 0, voice: 1 }
  const written = writeChords(score, at, chords, bars)
  const accents = new Set(
    played.flatMap(({ isAccented, chords: [first] }) =>
      isAccented && first ? [first.start] : [],
    ),
  )
  return produce(written, ({ parts: [part] }) => {
    part?.staves[0]?.measures.forEach(({ voices: [, voice] }, measure) => {
      if (!voice) return
      const starts = eventStarts(voice)
      voice.events.forEach((event, index) => {
        if (accents.has(measure * whole + (starts[index] ?? 0))) {
          event.articulations = ['accent']
        }
      })
      voice.events = asSecondVoice(voice.events)
    })
  })
}

// A score for guitar with the words and the chord names of a song, and rests
// for its melody. Its measures are a guess, as those of any chord sheet are.
// With `fillsPhrases` the last chord of a line of three is held for a second
// measure.
export function writeLeadSheet(
  sheet: LeadSheet,
  chordTones: ChordTones,
  shapes: ChordShapes,
  fillsPhrases: boolean,
): { score: Score; report: ImportReport } {
  const { id, title, composer, time, tempo, guitar } = sheet
  const reporter = createReporter()
  const laid: Laid[] = []
  let count = 0
  for (const { name, lines, rhythm } of sheet.stretches) {
    const read = readSheet(
      lines,
      count,
      time,
      (chord) => chordTones(chord) !== undefined,
      fillsPhrases,
      reporter,
    )
    laid.push({ ...read, name, rhythm })
    count += read.measures.length
    if (count > MOST_MEASURES) {
      throw new TabError(
        `The song is too long for a score: over ${MOST_MEASURES} measures.`,
      )
    }
  }
  if (count === 0) throw new TabError('No words and no chords to write.')
  reportHeld(laid, reporter)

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
    const [start] = measures
    if (start && tempo !== undefined) start.tempo = tempo
    for (const { first, name, measures: written } of laid) {
      const meta = measures[first]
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
  const isStrummed = laid.some(({ rhythm }) => rhythm !== undefined)
  const strums = isStrummed
    ? inKey(chooseStrums(names, sheet.shapes, guitar, shapes, reporter), key)
    : undefined
  const score = strums ? writeStrums(named, laid, strums, time) : named
  const guessed = laid.flatMap(({ first, held }) =>
    held.map((measure) => ({ part: 0, staff: 0, measure: first + measure })),
  )
  return {
    score: markUnsure(score, guessed, 'guess'),
    report: reporter.report,
  }
}
