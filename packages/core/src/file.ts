// A score as a file of its own: everything Gakufu keeps about it, for
// backing it up and for moving it from one browser to another. MusicXML
// is for other programs; this is for Gakufu.

import {
  SCHEMA_VERSION,
  type Duration,
  type Event,
  type MeasureMeta,
  type Note,
  type Part,
  type Score,
  type StaffMeasure,
} from './model.ts'
import { STEPS } from './pitch.ts'
import { DURATION_BASES, isSupportedTuplet } from './ticks.ts'

// Thrown when a file is not a score Gakufu can open. Its message is for
// the person who chose the file.
export class ScoreFileError extends Error {}

const FORMAT = 'gakufu'

export function scoreToFile(score: Score): string {
  return JSON.stringify({ format: FORMAT, score })
}

type Json = Record<string, unknown>

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isOneOf<T extends string | number>(
  value: unknown,
  choices: readonly T[],
): value is T {
  return choices.some((choice) => choice === value)
}

function isOptional(value: unknown, type: 'string' | 'number' | 'boolean') {
  return value === undefined || typeof value === type
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

const CLEFS = ['treble', 'bass', 'treble8vb']
const ARTICULATIONS = ['staccato', 'accent', 'tenuto', 'marcato']
const DYNAMICS = ['pp', 'p', 'mp', 'mf', 'f', 'ff']

function isDuration(value: unknown): value is Duration {
  if (!isObject(value)) return false
  const { tuplet } = value
  const tupletFits =
    tuplet === undefined ||
    (isObject(tuplet) &&
      isCount(tuplet.actual) &&
      isCount(tuplet.normal) &&
      isSupportedTuplet({ actual: tuplet.actual, normal: tuplet.normal }))
  return (
    isOneOf(value.base, DURATION_BASES) &&
    isOneOf(value.dots, [0, 1, 2]) &&
    tupletFits
  )
}

function isNote(value: unknown): value is Note {
  return (
    isObject(value) &&
    isOneOf(value.step, STEPS) &&
    isOneOf(value.alter, [-2, -1, 0, 1, 2]) &&
    typeof value.octave === 'number' &&
    Number.isInteger(value.octave) &&
    isOptional(value.tieToNext, 'boolean') &&
    (value.string === undefined || isCount(value.string)) &&
    (value.fret === undefined || isCount(value.fret))
  )
}

function isEvent(value: unknown): value is Event {
  if (!isObject(value)) return false
  const { notes, articulations, lyrics } = value
  return (
    isDuration(value.duration) &&
    Array.isArray(notes) &&
    notes.every(isNote) &&
    (articulations === undefined ||
      (Array.isArray(articulations) &&
        articulations.every((mark) => isOneOf(mark, ARTICULATIONS)))) &&
    (value.dynamic === undefined || isOneOf(value.dynamic, DYNAMICS)) &&
    isOptional(value.chordSymbol, 'string') &&
    (lyrics === undefined ||
      (Array.isArray(lyrics) &&
        lyrics.every(
          (lyric) =>
            isObject(lyric) &&
            isCount(lyric.verse) &&
            typeof lyric.text === 'string' &&
            isOptional(lyric.hyphenAfter, 'boolean'),
        ))) &&
    isOptional(value.slurStart, 'boolean') &&
    isOptional(value.slurEnd, 'boolean')
  )
}

function isStaffMeasure(value: unknown): value is StaffMeasure {
  return (
    isObject(value) &&
    isOneOf(value.clef, CLEFS) &&
    Array.isArray(value.voices) &&
    value.voices.every(
      (voice) =>
        isObject(voice) &&
        Array.isArray(voice.events) &&
        voice.events.every(isEvent),
    )
  )
}

// A part whose every staff has one measure for each of the score's.
function isPart(value: unknown, measures: number): value is Part {
  if (!isObject(value)) return false
  const { staves, tuning, recorder } = value
  return (
    isOneOf(value.instrument, ['piano', 'recorder', 'guitar']) &&
    Array.isArray(staves) &&
    staves.length > 0 &&
    staves.every(
      (staff) =>
        isObject(staff) &&
        Array.isArray(staff.measures) &&
        staff.measures.length === measures &&
        staff.measures.every(isStaffMeasure),
    ) &&
    (tuning === undefined ||
      (Array.isArray(tuning) && tuning.length > 0 && tuning.every(isCount))) &&
    (value.capo === undefined || isCount(value.capo)) &&
    isOptional(value.showTab, 'boolean') &&
    (recorder === undefined ||
      (isObject(recorder) &&
        isOneOf(recorder.size, ['soprano', 'alto']) &&
        isOneOf(recorder.system, ['baroque', 'german'])))
  )
}

function isMeasureMeta(value: unknown): value is MeasureMeta {
  if (!isObject(value)) return false
  const { time, key, ending } = value
  return (
    isObject(time) &&
    isCount(time.beats) &&
    time.beats > 0 &&
    isOneOf(time.beatType, [1, 2, 4, 8, 16, 32]) &&
    isObject(key) &&
    typeof key.fifths === 'number' &&
    Number.isInteger(key.fifths) &&
    Math.abs(key.fifths) <= 7 &&
    isOneOf(key.mode, ['major', 'minor']) &&
    (value.tempo === undefined ||
      (typeof value.tempo === 'number' && value.tempo > 0)) &&
    isOptional(value.pickup, 'boolean') &&
    isOptional(value.repeatStart, 'boolean') &&
    isOptional(value.repeatEnd, 'boolean') &&
    (ending === undefined ||
      (Array.isArray(ending) && ending.every(isCount))) &&
    (value.recognized === undefined || isCount(value.recognized))
  )
}

function isScore(value: unknown): value is Score {
  if (!isObject(value)) return false
  const { measures, parts } = value
  return (
    typeof value.id === 'string' &&
    typeof value.title === 'string' &&
    isOptional(value.composer, 'string') &&
    Array.isArray(measures) &&
    measures.length > 0 &&
    measures.every(isMeasureMeta) &&
    Array.isArray(parts) &&
    parts.length > 0 &&
    parts.every((part) => isPart(part, measures.length))
  )
}

// The score in a Gakufu file, under a new id so that opening a copy never
// replaces the score it was copied from.
export function scoreFromFile(text: string, id: string): Score {
  let file: unknown
  try {
    file = JSON.parse(text)
  } catch {
    throw new ScoreFileError('This is not a Gakufu file.')
  }
  if (!isObject(file) || file.format !== FORMAT || !isObject(file.score)) {
    throw new ScoreFileError('This is not a Gakufu file.')
  }
  const { score } = file
  if (score.schemaVersion !== SCHEMA_VERSION) {
    throw new ScoreFileError(
      'This file was saved by a newer Gakufu than this one can open.',
    )
  }
  if (!isScore(score)) {
    throw new ScoreFileError('This Gakufu file is damaged.')
  }
  return { ...score, id }
}
