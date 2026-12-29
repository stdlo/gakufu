// A score as a file of its own: everything Gakufu keeps about it, for
// backing it up and for moving it from one browser to another. MusicXML
// is for other programs; this is for Gakufu.

import {
  ARTICULATIONS,
  DYNAMICS,
  FASTEST_TEMPO,
  fingersOf,
  HAIRPINS,
  HIGHEST_OCTAVE,
  JUMP_WORDS,
  LOWEST_OCTAVE,
  OCTAVE_LINE_KINDS,
  PLUCKING_FINGERS,
  SCHEMA_VERSION,
  SIDES,
  SLOWEST_TEMPO,
  SOUNDS,
  type Duration,
  type Event,
  type ImportedSound,
  type Instrument,
  type Lyric,
  type MeasureMeta,
  type Note,
  type OctaveLine,
  type Part,
  type Score,
  type StaffMeasure,
  type StaffTime,
} from './model.ts'
import { dropUnknownFields } from './knownFields.ts'
import { areOctaveLines } from './octaveLines.ts'
import { fromOlderVersion } from './olderScores.ts'
import { STEPS } from './pitch.ts'
import { areTempoWords } from './tempoWords.ts'
import {
  DURATION_BASES,
  isSupportedTuplet,
  TICKS_PER_QUARTER,
} from './ticks.ts'

// Thrown when a file is not a score Gakufu can open. Its message is for
// the person who chose the file.
export class ScoreFileError extends Error {}

// Thrown when a file is whole but this Gakufu is too old for it.
export class NewerFileError extends ScoreFileError {}

// The largest file opened, in bytes. A long score's is well under a megabyte.
export const LARGEST_SCORE_FILE = 20 * 1024 * 1024

const FORMAT = 'gakufu'

// The oldest version of a file that is opened. Each version since has only
// added to what a score can hold, so an older file passes the same check.
// Where a version changed what an older score means, `fromOlderVersion`
// rewrites the score once it is checked.
const OLDEST_VERSION = 1

// A file says the version it was written in, whatever version the score
// was first made in, so that an older Gakufu refuses what it cannot read.
export function scoreToFile(score: Score): string {
  return JSON.stringify({
    format: FORMAT,
    score: { ...score, schemaVersion: SCHEMA_VERSION },
  })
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

// A whole number within limits. The limits below are far past any real
// score, and keep a file from asking the editor to draw or play
// something that would hang it.
function isWithin(
  value: unknown,
  least: number,
  most: number,
): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= least &&
    value <= most
  )
}

// How many verses a note can have words of.
export const MOST_VERSES = 20

const MOST = {
  measures: 10_000,
  // An imported orchestral score or a MIDI file of many tracks has more
  // parts than anyone writes here, and must still save and open.
  parts: 64,
  staves: 2,
  voices: 2,
  events: 256,
  notes: 12,
  // Of the whole score. A piano piece of 333 measures has 4,069.
  eventsInScore: 200_000,
  strings: 12,
  fret: 36,
  capo: 24,
  verse: MOST_VERSES,
  ending: 99,
  beats: 64,
  tupletNotes: 64,
  // The ticks of the longest measure, 64 whole notes.
  measureTicks: 64 * 4 * TICKS_PER_QUARTER,
  // A measure has few things to check: its length, its range, a jump.
  passed: 8,
}

// The longest texts, in characters. A lyric can be a whole line of a chord
// sheet. Tempo words have a limit of their own.
export const LONGEST_TEXT = {
  title: 1000,
  composer: 1000,
  lyric: 1000,
  chordSymbol: 200,
  finding: 200,
  // A soundfont's own name, and one of its sounds'.
  soundName: 256,
}

// The words of one note as far as a file can hold them: those of the first
// verses, each cut to the longest there is.
export function lyricsWithin(lyrics: Lyric[]): Lyric[] {
  return lyrics
    .filter(({ verse }) => verse <= MOST_VERSES)
    .map((lyric) => ({
      ...lyric,
      text: lyric.text.slice(0, LONGEST_TEXT.lyric),
    }))
}

function isText(value: unknown, longest: number): value is string {
  return typeof value === 'string' && value.length <= longest
}

const INSTRUMENTS: Instrument[] = ['piano', 'recorder', 'guitar']
const CLEFS = ['treble', 'bass', 'treble8vb', 'treble8va']
const UNSURE_FROM = ['page', 'take', 'guess']
const JUMPS = Object.keys(JUMP_WORDS)

function isDuration(value: unknown): value is Duration {
  if (!isObject(value)) return false
  const { tuplet } = value
  const tupletFits =
    tuplet === undefined ||
    (isObject(tuplet) &&
      isWithin(tuplet.actual, 1, MOST.tupletNotes) &&
      isWithin(tuplet.normal, 1, MOST.tupletNotes) &&
      isSupportedTuplet({ actual: tuplet.actual, normal: tuplet.normal }))
  return (
    isOneOf(value.base, DURATION_BASES) &&
    isOneOf(value.dots, [0, 1, 2]) &&
    tupletFits
  )
}

// Whether a note's fingers are ones its instrument has. Only a piano's
// finger has a side to be printed on, and only a guitar's note is plucked,
// by a finger whose letter has one.
function hasOwnFingers(note: Json, instrument: Instrument): boolean {
  const { finger, fingerSide, pluck, pluckSide } = note
  return (
    (finger === undefined || isOneOf(finger, fingersOf(instrument))) &&
    (fingerSide === undefined ||
      (instrument === 'piano' &&
        finger !== undefined &&
        isOneOf(fingerSide, SIDES))) &&
    (pluck === undefined ||
      (instrument === 'guitar' && isOneOf(pluck, PLUCKING_FINGERS))) &&
    (pluckSide === undefined ||
      (pluck !== undefined && isOneOf(pluckSide, SIDES)))
  )
}

function isNote(value: unknown, instrument: Instrument): value is Note {
  return (
    isObject(value) &&
    isOneOf(value.step, STEPS) &&
    isOneOf(value.alter, [-2, -1, 0, 1, 2]) &&
    isWithin(value.octave, LOWEST_OCTAVE, HIGHEST_OCTAVE) &&
    isOptional(value.tieToNext, 'boolean') &&
    (value.string === undefined || isWithin(value.string, 1, MOST.strings)) &&
    (value.fret === undefined || isWithin(value.fret, 0, MOST.fret)) &&
    hasOwnFingers(value, instrument)
  )
}

function isEvent(value: unknown, instrument: Instrument): value is Event {
  if (!isObject(value)) return false
  const { notes, articulations, lyrics, fermata, fermataSide } = value
  const { hairpinStart, pedalStart, pedalEnd } = value
  return (
    isDuration(value.duration) &&
    Array.isArray(notes) &&
    notes.length <= MOST.notes &&
    notes.every((note) => isNote(note, instrument)) &&
    // Only a rest that carries nothing can be left unprinted.
    (value.hidden === undefined ||
      (value.hidden === true && Object.keys(value).length === 3)) &&
    (articulations === undefined ||
      (Array.isArray(articulations) &&
        articulations.length <= ARTICULATIONS.length &&
        articulations.every((mark) => isOneOf(mark, ARTICULATIONS)))) &&
    (value.dynamic === undefined || isOneOf(value.dynamic, DYNAMICS)) &&
    (value.chordSymbol === undefined ||
      isText(value.chordSymbol, LONGEST_TEXT.chordSymbol)) &&
    (lyrics === undefined ||
      (Array.isArray(lyrics) &&
        lyrics.length <= MOST.verse &&
        lyrics.every(
          (lyric) =>
            isObject(lyric) &&
            isWithin(lyric.verse, 1, MOST.verse) &&
            isText(lyric.text, LONGEST_TEXT.lyric) &&
            isOptional(lyric.hyphenAfter, 'boolean') &&
            (lyric.heldOver === undefined ||
              isWithin(lyric.heldOver, 1, MOST.eventsInScore)),
        ))) &&
    isOptional(value.slurStart, 'boolean') &&
    isOptional(value.slurEnd, 'boolean') &&
    isOptional(fermata, 'boolean') &&
    (fermataSide === undefined ||
      (fermata === true && isOneOf(fermataSide, SIDES))) &&
    (hairpinStart === undefined || isOneOf(hairpinStart, HAIRPINS)) &&
    isOptional(value.hairpinEnd, 'boolean') &&
    // Only a piano has a sustain pedal.
    (instrument === 'piano'
      ? isOptional(pedalStart, 'boolean') && isOptional(pedalEnd, 'boolean')
      : pedalStart === undefined && pedalEnd === undefined)
  )
}

// The clefs a measure changes to: each at a later tick than the one before,
// after the measure's start, and another clef than the one it follows.
function areClefChanges(value: unknown, start: unknown): boolean {
  if (value === undefined) return true
  if (!Array.isArray(value) || value.length === 0) return false
  let tick = 0
  let clef = start
  return value.every((change) => {
    if (!isObject(change)) return false
    const { at, clef: next } = change
    if (!isWithin(at, tick + 1, MOST.measureTicks)) return false
    if (!isOneOf(next, CLEFS) || next === clef) return false
    tick = at
    clef = next
    return true
  })
}

// A staff's measure with one or two voices, the first of which is never
// empty: the editor always leaves rests there. Every rest of the first is
// printed, and something of a second is.
function isStaffMeasure(
  value: unknown,
  instrument: Instrument,
): value is StaffMeasure {
  if (!isObject(value) || !Array.isArray(value.voices)) return false
  const [first] = value.voices
  return (
    isOneOf(value.clef, CLEFS) &&
    areClefChanges(value.clefChanges, value.clef) &&
    isOptional(value.unsureOf, 'number') &&
    (value.unsureFrom === undefined ||
      isOneOf(value.unsureFrom, UNSURE_FROM)) &&
    (value.passed === undefined ||
      (Array.isArray(value.passed) &&
        value.passed.length <= MOST.passed &&
        value.passed.every((finding) =>
          isText(finding, LONGEST_TEXT.finding),
        ))) &&
    isWithin(value.voices.length, 1, MOST.voices) &&
    value.voices.every(
      (voice) =>
        isObject(voice) &&
        Array.isArray(voice.events) &&
        voice.events.length <= MOST.events &&
        voice.events.every((event) => isEvent(event, instrument)) &&
        (voice.events.length === 0 ||
          voice.events.some((event) => !event.hidden)),
    ) &&
    isObject(first) &&
    Array.isArray(first.events) &&
    first.events.length > 0 &&
    first.events.every((event) => isObject(event) && !event.hidden)
  )
}

function isStaffTime(value: unknown): value is StaffTime {
  return (
    isObject(value) &&
    isWithin(value.measure, 0, MOST.measures) &&
    isWithin(value.tick, 0, MOST.measureTicks)
  )
}

// A staff's octave lines, which a file saved before there were any has not:
// each of a kind, from a moment of the staff up to a later one, in order,
// and no two over the same moment.
function areStaffOctaveLines(
  value: unknown,
  measures: number,
): value is OctaveLine[] | undefined {
  if (value === undefined) return true
  return (
    Array.isArray(value) &&
    value.length <= MOST.measures &&
    value.every(
      (line): line is OctaveLine =>
        isObject(line) &&
        isOneOf(line.kind, OCTAVE_LINE_KINDS) &&
        isStaffTime(line.from) &&
        isStaffTime(line.to),
    ) &&
    areOctaveLines(value, measures)
  )
}

function isImportedSound(value: unknown): value is ImportedSound {
  return (
    isObject(value) &&
    typeof value.font === 'string' &&
    /^[0-9a-z-]{1,40}$/.test(value.font) &&
    isText(value.fontName, LONGEST_TEXT.soundName) &&
    isWithin(value.bank, 0, 0xffff) &&
    isWithin(value.program, 0, 0xffff) &&
    isText(value.name, LONGEST_TEXT.soundName)
  )
}

// A part whose every staff has one measure for each of the score's.
function isPart(value: unknown, measures: number): value is Part {
  if (!isObject(value)) return false
  const { instrument, staves, tuning, recorder } = value
  return (
    isOneOf(instrument, INSTRUMENTS) &&
    Array.isArray(staves) &&
    isWithin(staves.length, 1, MOST.staves) &&
    staves.every(
      (staff) =>
        isObject(staff) &&
        Array.isArray(staff.measures) &&
        staff.measures.length === measures &&
        staff.measures.every((measure) =>
          isStaffMeasure(measure, instrument),
        ) &&
        areStaffOctaveLines(staff.octaveLines, measures),
    ) &&
    (tuning === undefined ||
      (Array.isArray(tuning) &&
        isWithin(tuning.length, 1, MOST.strings) &&
        tuning.every((open) => isWithin(open, 0, 127)))) &&
    (value.capo === undefined || isWithin(value.capo, 0, MOST.capo)) &&
    isOptional(value.showTab, 'boolean') &&
    isOptional(value.showFingerings, 'boolean') &&
    isOptional(value.showNoteNames, 'boolean') &&
    (value.sound === undefined || isOneOf(value.sound, SOUNDS)) &&
    (value.importedSound === undefined ||
      isImportedSound(value.importedSound)) &&
    (recorder === undefined ||
      (isObject(recorder) &&
        isOneOf(recorder.size, ['soprano', 'alto']) &&
        isOneOf(recorder.system, ['baroque', 'german'])))
  )
}

function isMeasureMeta(value: unknown): value is MeasureMeta {
  if (!isObject(value)) return false
  const { time, key, ending, tempoWords } = value
  return (
    isObject(time) &&
    isWithin(time.beats, 1, MOST.beats) &&
    isOneOf(time.beatType, [1, 2, 4, 8, 16, 32, 64]) &&
    isObject(key) &&
    isWithin(key.fifths, -7, 7) &&
    isOneOf(key.mode, ['major', 'minor']) &&
    (value.tempo === undefined ||
      (typeof value.tempo === 'number' &&
        value.tempo >= SLOWEST_TEMPO &&
        value.tempo <= FASTEST_TEMPO)) &&
    (value.tempoBeat === undefined ||
      (isDuration(value.tempoBeat) && value.tempoBeat.tuplet === undefined)) &&
    isOptional(value.pickup, 'boolean') &&
    isOptional(value.repeatStart, 'boolean') &&
    isOptional(value.repeatEnd, 'boolean') &&
    (ending === undefined ||
      (Array.isArray(ending) &&
        ending.length <= MOST.ending &&
        ending.every((pass) => isWithin(pass, 1, MOST.ending)))) &&
    (value.recognized === undefined ||
      isWithin(value.recognized, 0, MOST.measures)) &&
    (tempoWords === undefined ||
      (typeof tempoWords === 'string' && areTempoWords(tempoWords))) &&
    isOptional(value.segno, 'boolean') &&
    isOptional(value.coda, 'boolean') &&
    isOptional(value.toCoda, 'boolean') &&
    isOptional(value.fine, 'boolean') &&
    (value.jump === undefined || isOneOf(value.jump, JUMPS))
  )
}

function isScore(value: unknown): value is Score {
  if (!isObject(value)) return false
  const { measures, parts } = value
  return (
    typeof value.id === 'string' &&
    isText(value.title, LONGEST_TEXT.title) &&
    (value.composer === undefined ||
      isText(value.composer, LONGEST_TEXT.composer)) &&
    Array.isArray(measures) &&
    isWithin(measures.length, 1, MOST.measures) &&
    measures.every(isMeasureMeta) &&
    Array.isArray(parts) &&
    isWithin(parts.length, 1, MOST.parts) &&
    parts.every((part) => isPart(part, measures.length)) &&
    eventCount(parts) <= MOST.eventsInScore
  )
}

function eventCount(parts: Part[]): number {
  let count = 0
  for (const { staves } of parts) {
    for (const { measures } of staves) {
      for (const { voices } of measures) {
        for (const { events } of voices) count += events.length
      }
    }
  }
  return count
}

// A title or a name on one line and in its own order: with no control
// characters, and none of those that turn the direction of the text round
// them, by which it could be shown as another than it is.
function plain(text: string): string {
  return text
    .replaceAll(/\p{Cc}+/gu, ' ')
    .replaceAll(/[\u202a-\u202e\u2066-\u2069]/g, '')
}

function withPlainSoundName(part: Part): Part {
  const { importedSound: sound } = part
  if (!sound) return part
  const { fontName, name } = sound
  return {
    ...part,
    importedSound: { ...sound, fontName: plain(fontName), name: plain(name) },
  }
}

// The score in a Gakufu file, with only what the model has of it. It is under
// a new id, so that opening a copy never replaces the score it was copied
// from.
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
  const version = score.schemaVersion
  if (typeof version === 'number' && version > SCHEMA_VERSION) {
    throw new NewerFileError(
      'This file was saved by a newer Gakufu than this one can open.',
    )
  }
  if (!isWithin(version, OLDEST_VERSION, SCHEMA_VERSION) || !isScore(score)) {
    throw new ScoreFileError('This Gakufu file is damaged.')
  }
  dropUnknownFields(score)
  const current = fromOlderVersion(score)
  const { title, composer, parts } = current
  return {
    ...current,
    id,
    title: plain(title),
    parts: parts.map(withPlainSoundName),
    ...(composer !== undefined && { composer: plain(composer) }),
  }
}
