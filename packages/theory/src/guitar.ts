// How to play a chord or a note on a guitar.

import { midiNumber, STANDARD_GUITAR_TUNING, type Pitch } from '@gakufu/core'
import guitarChords from '@tombatossals/chords-db/lib/guitar.json' with { type: 'json' }
import { chordSemitones, parseChord, type Chord } from './chord.ts'
import { searchShapes } from './guitarSearch.ts'
import { modulo, semitoneOf, type PitchClass } from './pitchClass.ts'
import {
  frettedFrets,
  isHoldable,
  openStrings,
  toVoicing,
  type Guitar,
  type Shape,
  type Voicing,
} from './voicing.ts'

const HIGHEST_FRET = 19
const FEWEST_STRINGS = 3

// Chords with the same notes share their shapes, whatever their names:
// Am7 and C6, or C and C/G.
function notesKey(semitones: Iterable<number>): string {
  return [...semitones].toSorted((a, b) => a - b).join(' ')
}

// chords-db spells out two kinds that a symbol writes short.
const RECORDED_SUFFIXES = new Map([
  ['major', ''],
  ['minor', 'm'],
])

type RecordedPosition = { frets: number[]; fingers: number[]; baseFret: number }

function recordedShape({ frets, fingers, baseFret }: RecordedPosition): Shape {
  return {
    // chords-db counts frets from the shape's own first fret, and writes a
    // string that isn't played as -1.
    frets: frets.map((fret) => {
      if (fret < 0) return undefined
      return fret === 0 ? 0 : fret + baseFret - 1
    }),
    fingers: fingers.map((finger) => finger || undefined),
  }
}

function indexRecordedShapes(): Map<string, Shape[]> {
  const index = new Map<string, Shape[]>()
  for (const { key, suffix, positions } of Object.values(
    guitarChords.chords,
  ).flat()) {
    const chord = parseChord(key + (RECORDED_SUFFIXES.get(suffix) ?? suffix))
    if (!chord) continue
    const notes = notesKey(chordSemitones(chord))
    const shapes = index.get(notes) ?? []
    index.set(notes, [...shapes, ...positions.map(recordedShape)])
  }
  return index
}

let recordedShapes: Map<string, Shape[]> | undefined

function shapesOnRecord(chord: Chord, semitonesUp: number): Shape[] {
  recordedShapes ??= indexRecordedShapes()
  const held = [...chordSemitones(chord)].map((semitone) =>
    modulo(semitone - semitonesUp, 12),
  )
  return recordedShapes.get(notesKey(held)) ?? []
}

// The shape with the strings below the first one that sounds the bass left
// out, as a player leaves them out.
function fromBassUp(shape: Shape, open: number[], bass: number): Shape {
  const first = shape.frets.findIndex(
    (fret, string) =>
      fret !== undefined && ((open[string] ?? 0) + fret) % 12 === bass,
  )
  const silence = <T>(value: T, string: number) =>
    string < first ? undefined : value
  return {
    frets: shape.frets.map(silence),
    fingers: shape.fingers.map(silence),
  }
}

// The chord's notes as it spells them, its bass too if it is no tone.
function noteNames({ tones, bass }: Chord): PitchClass[] {
  return tones.some((tone) => semitoneOf(tone) === semitoneOf(bass))
    ? tones
    : [bass, ...tones]
}

// Whether a voicing is the chord: its bass at the bottom and nothing
// missing. A chord of four notes or more may lose its plain fifth, which
// is the first note a guitarist gives up.
function isChord({ notes, omits }: Voicing, chord: Chord): boolean {
  const lowest = Math.min(...notes.map(midiNumber))
  const fifth = modulo(semitoneOf(chord.root) + 7, 12)
  return (
    notes.length >= FEWEST_STRINGS &&
    modulo(lowest, 12) === semitoneOf(chord.bass) &&
    omits.every((tone) => chord.tones.length > 3 && semitoneOf(tone) === fifth)
  )
}

function hasOnlyNotesOf(shape: Shape, open: number[], chord: Chord): boolean {
  const semitones = chordSemitones(chord)
  return shape.frets.every(
    (fret, string) =>
      fret === undefined || semitones.has(((open[string] ?? 0) + fret) % 12),
  )
}

// Whether a shape is another with some strings left out, or the same one.
function isPartOf(shape: Shape, other: Shape): boolean {
  return shape.frets.every(
    (fret, string) => fret === undefined || fret === other.frets[string],
  )
}

// The fret the hand sits at, or 0 when every string is open.
function position(shape: Shape): number {
  const pressed = frettedFrets(shape)
  return pressed.length > 0 ? Math.min(...pressed) : 0
}

// How far a tuning lies above standard, when every string is moved alike.
function semitonesAboveStandard(open: number[]): number | undefined {
  const [lowest = 0] = open
  const [standardLowest = 0] = STANDARD_GUITAR_TUNING
  const moved = lowest - standardLowest
  const isMovedAlike =
    open.length === STANDARD_GUITAR_TUNING.length &&
    STANDARD_GUITAR_TUNING.every((note, i) => note + moved === open[i])
  return isMovedAlike ? moved : undefined
}

// chords-db's voicings of a chord, each checked note by note, since the
// data has mistakes in it. One that is only part of another is left out.
function voicingsOnRecord(
  chord: Chord,
  guitar: Guitar,
  semitonesUp: number,
): Voicing[] {
  const open = openStrings(guitar)
  const voicings = shapesOnRecord(chord, semitonesUp)
    .filter((shape) => hasOnlyNotesOf(shape, open, chord))
    .map((shape) => fromBassUp(shape, open, semitoneOf(chord.bass)))
    .filter(isHoldable)
    .map((shape) => toVoicing(shape, guitar, noteNames(chord)))
    .filter((voicing) => isChord(voicing, chord))
  return voicings.filter(
    (voicing, i) =>
      !voicings.some(
        (other, j) =>
          isPartOf(voicing, other) && (j < i || !isPartOf(other, voicing)),
      ),
  )
}

// The chord's voicings, from the nut up the neck: chords-db's in standard
// tuning or one that moves every string alike, and shapes worked out from
// the tuning in any other, or for a chord chords-db doesn't have.
export function guitarVoicings(chord: Chord, guitar: Guitar): Voicing[] {
  const open = openStrings(guitar)
  const semitonesUp = semitonesAboveStandard(open)
  if (semitonesUp !== undefined) {
    const voicings = voicingsOnRecord(chord, guitar, semitonesUp)
    if (voicings.length > 0) {
      return voicings.toSorted((a, b) => position(a) - position(b))
    }
  }
  const wanted = chordSemitones(chord)
  return searchShapes({ open, wanted, bass: semitoneOf(chord.bass) }).map(
    (shape) => toVoicing(shape, guitar, noteNames(chord)),
  )
}

// Every place on the neck that sounds a pitch, nearest the nut first.
export function guitarPlaces(pitch: Pitch, guitar: Guitar): Voicing[] {
  const open = openStrings(guitar)
  return open
    .map((openString, string) => ({
      string,
      fret: midiNumber(pitch) - openString,
    }))
    .filter(({ fret }) => fret >= 0 && fret + guitar.capo <= HIGHEST_FRET)
    .toSorted((a, b) => a.fret - b.fret)
    .map(({ string, fret }) => {
      const frets = open.map((_, other) =>
        other === string ? fret : undefined,
      )
      const fingers = open.map(() => undefined)
      return toVoicing({ frets, fingers }, guitar, [pitch])
    })
}
