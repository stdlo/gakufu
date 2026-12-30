// What can be taken out of a score for an instrument, the pitches it can be
// written at there, and what stays behind.

import {
  chordsByTick,
  HIGHEST_OCTAVE,
  intervalForSemitones,
  isEmpty,
  isRest,
  linesOfScore,
  LOWEST_OCTAVE,
  measureMetaAt,
  midiNumber,
  partAt,
  pitchFromMidi,
  takeLine,
  transposeKey,
  transposeScoreBy,
  type ChordNote,
  type Event,
  type Instrument,
  type KeySignature,
  type Line,
  type Part,
  type Score,
  type StaffMeasure,
} from '@gakufu/core'
import { struckOutOfRange } from './instrument.ts'
import { nameOfKey } from './musicKeys.ts'

export type Choice = {
  line: Line
  instrument: Instrument
  // The note of each chord that is taken where the instrument has only one.
  chordNote: ChordNote
}

// Whether an instrument sounds one note at a time.
export function playsOneNote(instrument: Instrument): boolean {
  return instrument === 'recorder'
}

// The lines an instrument can be given: one that sounds a note at a time has
// no two voices.
export function linesFor(score: Score, instrument: Instrument): Line[] {
  return linesOfScore(score).filter(
    ({ voice }) => !playsOneNote(instrument) || voice !== undefined,
  )
}

const HANDS = ['right hand', 'left hand']
const VOICES = ['upper voice', 'lower voice']

function capital(words: string): string {
  return words.charAt(0).toUpperCase() + words.slice(1)
}

// What a line is called: its part where there are several, its hand on a
// piano, and its voice where the staff has two.
export function nameOfLine(score: Score, line: Line): string {
  const { part, staff, voice } = line
  const hasTwoVoices =
    linesOfScore(score).filter(
      (other) => other.part === part && other.staff === staff,
    ).length > 1
  const voiceName = voice === undefined ? 'both voices' : VOICES[voice]
  const names = [
    score.parts.length > 1 && `part ${part + 1}`,
    partAt(score, part).staves.length > 1 && HANDS[staff],
    hasTwoVoices && voiceName,
  ].filter((name) => typeof name === 'string')
  return capital(names.join(', ') || partAt(score, part).instrument)
}

function eventsIn(score: Score, { part, staff, voice }: Line): Event[] {
  const measures = partAt(score, part).staves[staff]?.measures ?? []
  return measures.flatMap(({ voices }) =>
    voices.flatMap(({ events }, index) =>
      voice === undefined || index === voice ? events : [],
    ),
  )
}

export function hasChords(score: Score, line: Line): boolean {
  return eventsIn(score, line).some(({ notes }) => notes.length > 1)
}

// How a guitarist plays a note along its string.
const GUITAR_MARKS = ['legato', 'bend', 'slideIn', 'slideOut'] as const

// What of the score a new one is made without, in a few words each.
export function leftOut(score: Score, choice: Choice): string[] {
  const { line, instrument } = choice
  const part = partAt(score, line.part)
  const taken = eventsIn(score, line)
  const notes = taken.flatMap((event) => event.notes)
  const other = line.staff === 0 ? 1 : 0
  const isInUse = (staff: number) =>
    part.staves[staff]?.measures.some((measure) => !isEmpty(measure)) ?? false
  const isOthers = part.instrument !== instrument
  const { voice } = line
  return [
    score.parts.length > 1 ? 'other parts' : isInUse(other) && HANDS[other],
    voice !== undefined &&
      eventsIn(score, { ...line, voice: 1 - voice }).some(
        (event) => !isRest(event),
      ) &&
      VOICES[1 - voice],
    playsOneNote(instrument) && hasChords(score, line) && 'chord notes',
    isOthers && taken.some((event) => event.pedalStart) && 'pedal',
    isOthers && notes.some(({ finger, pluck }) => finger ?? pluck) && 'fingers',
    isOthers && notes.some(({ fret }) => fret !== undefined) && 'frets',
    isOthers &&
      notes.some((note) => GUITAR_MARKS.some((mark) => note[mark])) &&
      'slides and bends',
  ].filter((name) => typeof name === 'string')
}

// The octaves a line can be moved by, the nearest first.
const OCTAVES = [0, 1, -1, 2, -2, 3, -3]
// The distances to every other key, in semitones, the nearest first.
const TO_OTHER_KEYS = [1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6]

// The lowest and the highest note a score can hold.
const LOWEST_WRITTEN = midiNumber({
  step: 'C',
  alter: 0,
  octave: LOWEST_OCTAVE,
})
const HIGHEST_WRITTEN = midiNumber({
  step: 'B',
  alter: 0,
  octave: HIGHEST_OCTAVE,
})

function keyMoved(key: KeySignature, semitones: number): KeySignature {
  return transposeKey(key, intervalForSemitones(semitones, key)).key
}

function nameOfOctaves(octaves: number): string {
  if (octaves === 0) return 'As written'
  const direction = octaves > 0 ? 'up' : 'down'
  const count = Math.abs(octaves)
  return count === 1 ? `Octave ${direction}` : `${count} octaves ${direction}`
}

// How far a line is moved, by octaves and to another key by semitones, how
// far that is in all, and how many of its notes are out of range there.
type Move = {
  octaves: number
  semitones: number
  distance: number
  outOfRange: number
}

// What a line strikes together, by voice, as the numbers of the notes, and how
// often it is there.
type Chord = { midis: number[][]; count: number }

function chordsIn(measures: StaffMeasure[]): Chord[] {
  const chords = new Map<string, Chord>()
  for (const measure of measures) {
    for (const struck of chordsByTick(measure).values()) {
      const midis = struck.map((notes) => notes.map(midiNumber))
      const name = JSON.stringify(midis)
      const chord = chords.get(name) ?? { midis, count: 0 }
      chord.count += 1
      chords.set(name, chord)
    }
  }
  return [...chords.values()]
}

// Where a line of these chords can be moved to for its part, the best first:
// to the octave that leaves the fewest notes out of range, not at all when
// that is another, and to the simplest other key that suits it better than
// the octave.
function movesFor(chords: Chord[], part: Part, key: KeySignature): Move[] {
  const moveBy = (octaves: number, semitones: number): Move[] => {
    const distance = 12 * octaves + semitones
    const isWritable = chords.every(({ midis }) =>
      midis
        .flat()
        .every(
          (midi) =>
            LOWEST_WRITTEN <= midi + distance &&
            midi + distance <= HIGHEST_WRITTEN,
        ),
    )
    if (!isWritable) return []
    const outOfRange = chords.reduce((sum, { midis, count }) => {
      const moved = midis.map((notes) =>
        notes.map((midi) => pitchFromMidi(midi + distance, key)),
      )
      return sum + count * struckOutOfRange(moved, part)
    }, 0)
    return [{ octaves, semitones, distance, outOfRange }]
  }
  const inOctaves = OCTAVES.flatMap((octaves) => moveBy(octaves, 0))
  const [octave] = inOctaves.toSorted((a, b) => a.outOfRange - b.outOfRange)
  if (!octave) throw new RangeError('The line fits a score in no octave')
  // Another key is worth its new fingerings only where it leaves fewer notes
  // out than the octave does, or as few from nearer by.
  const isBetter = ({ distance, outOfRange }: Move) =>
    outOfRange < octave.outOfRange ||
    (outOfRange === octave.outOfRange &&
      Math.abs(distance) < Math.abs(octave.distance))
  const signs = ({ semitones }: Move) =>
    Math.abs(keyMoved(key, semitones).fifths)
  const [other] = OCTAVES.flatMap((octaves) =>
    TO_OTHER_KEYS.flatMap((semitones) => moveBy(octaves, semitones)),
  )
    .filter(isBetter)
    .toSorted(
      (a, b) =>
        a.outOfRange - b.outOfRange ||
        signs(a) - signs(b) ||
        Math.abs(a.distance) - Math.abs(b.distance),
    )
  const asWritten = inOctaves.filter(({ octaves }) => octaves === 0)
  return [
    octave,
    ...(octave.octaves === 0 ? [] : asWritten),
    ...(other ? [other] : []),
  ]
}

// A pitch a line can be written at, and the score it is then.
export type Pitched = { name: string; score: Score }

// The ways to write a line for its instrument, the best first. A part that
// stays with its instrument stays where it is.
export function pitchesFor(score: Score, choice: Choice): Pitched[] {
  const { line, instrument, chordNote } = choice
  const inOctave = (octaves: number) =>
    takeLine(score, line, {
      instrument,
      octaves,
      ...(playsOneNote(instrument) && { chordNote }),
    })
  const asWritten = inOctave(0)
  if (partAt(score, line.part).instrument === instrument) {
    return [{ name: nameOfOctaves(0), score: asWritten }]
  }
  const chords = chordsIn(partAt(asWritten, 0).staves[0]?.measures ?? [])
  const { key } = measureMetaAt(score, 0)
  const moves = movesFor(chords, partAt(asWritten, 0), key)
  return moves.map(({ octaves, semitones }) =>
    semitones === 0
      ? { name: nameOfOctaves(octaves), score: inOctave(octaves) }
      : {
          name: `In ${nameOfKey(keyMoved(key, semitones))}`,
          score: transposeScoreBy(inOctave(octaves), semitones),
        },
  )
}
