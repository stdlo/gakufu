// What can be taken out of a score for an instrument, the pitches it can be
// written at there, and what stays behind.

import {
  HIGHEST_OCTAVE,
  instrumentRange,
  intervalForSemitones,
  isEmpty,
  linesOfScore,
  LOWEST_OCTAVE,
  measureMetaAt,
  midiNumber,
  partAt,
  takeLine,
  transposeKey,
  transposeScoreBy,
  type ChordNote,
  type Event,
  type Instrument,
  type KeySignature,
  type Line,
  type Range,
  type Score,
} from '@gakufu/core'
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
        (event) => event.notes.length > 0,
      ) &&
      VOICES[1 - voice],
    playsOneNote(instrument) && hasChords(score, line) && 'chord notes',
    isOthers && taken.some((event) => event.pedalStart) && 'pedal',
    isOthers && notes.some(({ finger, pluck }) => finger ?? pluck) && 'fingers',
    isOthers && notes.some(({ fret }) => fret !== undefined) && 'frets',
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

// How far a line is moved: by octaves, and to another key by semitones.
type Move = { octaves: number; semitones: number }

// Where a line that has each of these notes so many times can be moved to,
// the best first: to the octave that leaves the fewest of them out of range,
// not at all when that is another, and to the simplest other key that suits
// it better than the octave.
function movesFor(
  notes: Map<number, number>,
  range: Range,
  key: KeySignature,
): Move[] {
  const outOfRange = (semitones: number) =>
    [...notes].reduce((sum, [midi, count]) => {
      const moved = midi + semitones
      const isPlayed = range.lowest <= moved && moved <= range.highest
      return isPlayed ? sum : sum + count
    }, 0)
  const isWritable = (semitones: number) =>
    [...notes.keys()].every(
      (midi) =>
        LOWEST_WRITTEN <= midi + semitones &&
        midi + semitones <= HIGHEST_WRITTEN,
    )
  const [octaves = 0] = OCTAVES.filter((by) => isWritable(12 * by)).toSorted(
    (a, b) => outOfRange(12 * a) - outOfRange(12 * b),
  )
  // Another key is worth its new fingerings only where it leaves fewer notes
  // out than the octave does, or as few from nearer by.
  const isBetter = (semitones: number) => {
    const more = outOfRange(semitones) - outOfRange(12 * octaves)
    const isNearer = Math.abs(semitones) < Math.abs(12 * octaves)
    return more < 0 || (more === 0 && isNearer)
  }
  const [other] = OCTAVES.flatMap((by) =>
    TO_OTHER_KEYS.map((semitones) => ({
      move: { octaves: by, semitones },
      total: 12 * by + semitones,
      signs: Math.abs(keyMoved(key, semitones).fifths),
    })),
  )
    .filter(({ total }) => isWritable(total) && isBetter(total))
    .toSorted(
      (a, b) =>
        outOfRange(a.total) - outOfRange(b.total) ||
        a.signs - b.signs ||
        Math.abs(a.total) - Math.abs(b.total),
    )
  return [
    { octaves, semitones: 0 },
    ...(octaves !== 0 && isWritable(0) ? [{ octaves: 0, semitones: 0 }] : []),
    ...(other ? [other.move] : []),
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
  const notes = new Map<number, number>()
  for (const event of eventsIn(asWritten, { part: 0, staff: 0 })) {
    for (const midi of event.notes.map(midiNumber)) {
      notes.set(midi, (notes.get(midi) ?? 0) + 1)
    }
  }
  const { key } = measureMetaAt(score, 0)
  const range = instrumentRange(partAt(asWritten, 0))
  return movesFor(notes, range, key).map(({ octaves, semitones }) =>
    semitones === 0
      ? { name: nameOfOctaves(octaves), score: inOctave(octaves) }
      : {
          name: `In ${nameOfKey(keyMoved(key, semitones))}`,
          score: transposeScoreBy(inOctave(octaves), semitones),
        },
  )
}
