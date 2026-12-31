// How to play a chord or a note on a guitar.

import { midiNumber, semitonesAboveStandard, type Pitch } from '@gakufu/core'
import guitarChords from '@tombatossals/chords-db/lib/guitar.json' with { type: 'json' }
import { chordSemitones, parseChord, spareTone, type Chord } from './chord.ts'
import { searchShapes } from './guitarSearch.ts'
import { modulo, semitoneOf, type PitchClass } from './pitchClass.ts'
import {
  barres,
  frettedFrets,
  isHoldable,
  openStrings,
  toVoicing,
  type Guitar,
  type Shape,
  type Voicing,
} from './voicing.ts'

// The last fret of an acoustic guitar, counted from the nut.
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

// Whether a voicing is the chord: its bass at the bottom, and nothing
// missing but what the chord can spare.
function isChord({ notes, omits }: Voicing, chord: Chord): boolean {
  const lowest = Math.min(...notes.map(midiNumber))
  const spare = spareTone(chord)
  return (
    notes.length >= FEWEST_STRINGS &&
    modulo(lowest, 12) === semitoneOf(chord.bass) &&
    omits.every((tone) => tone === spare)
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

// An open chord lies within the first frets.
const LAST_OPEN_FRET = 4
const FEWEST_UNDER_BARRE = 4
// The highest a common barre chord is held.
const HIGHEST_USUAL_BARRE = 7

// Whether a shape is an open chord. Four fingers beside open strings are
// rare for a plain major or minor chord, which players hold with a barre
// instead, and common for any other.
function isOpenChord(shape: Shape, { quality, root, bass }: Chord): boolean {
  const isPlain =
    ['1 3 5', '1 b3 5'].includes(quality.degrees.join(' ')) &&
    semitoneOf(root) === semitoneOf(bass)
  const pressed = frettedFrets(shape)
  return (
    shape.frets.includes(0) &&
    pressed.every((fret) => fret <= LAST_OPEN_FRET) &&
    pressed.length <= (isPlain ? 3 : 4)
  )
}

// Whether the index finger lies across from the lowest string that sounds, no
// further up the neck than is common.
function isBarreChord(shape: Shape): boolean {
  const lowest = shape.frets.findIndex((fret) => fret !== undefined)
  const strings = shape.frets.filter((fret) => fret !== undefined).length
  return (
    strings >= FEWEST_UNDER_BARRE &&
    position(shape) <= HIGHEST_USUAL_BARRE &&
    barres(shape).some(({ finger, from }) => finger === 1 && from === lowest)
  )
}

// The shape a guitarist takes first comes first: an open chord, or else a
// barre chord. The rest stay in the order given, from the nut up.
function usualFirst(voicings: Voicing[], chord: Chord): Voicing[] {
  const usual =
    voicings.find((shape) => isOpenChord(shape, chord)) ??
    voicings.find(isBarreChord)
  return usual
    ? [usual, ...voicings.filter((voicing) => voicing !== usual)]
    : voicings
}

// The most strings shapes are worked out for, as many as any guitar has here.
const MOST_STRINGS = 8

// Shapes worked out from the tuning, from the nut up.
function voicingsWorkedOut(chord: Chord, guitar: Guitar): Voicing[] {
  if (guitar.tuning.length > MOST_STRINGS) return []
  const spare = spareTone(chord)
  return searchShapes({
    open: openStrings(guitar),
    wanted: chordSemitones(chord),
    spare: spare && semitoneOf(spare),
    bass: semitoneOf(chord.bass),
  }).map((shape) => toVoicing(shape, guitar, noteNames(chord)))
}

// The chord's voicings. In standard tuning, or one that moves every string
// alike, they are chords-db's, or worked out for a chord it doesn't have, with
// the usual one first and then from the nut up the neck. In any other tuning
// they are worked out, from the nut up.
export function guitarVoicings(chord: Chord, guitar: Guitar): Voicing[] {
  const semitonesUp = semitonesAboveStandard(openStrings(guitar))
  if (semitonesUp === undefined) return voicingsWorkedOut(chord, guitar)
  const onRecord = voicingsOnRecord(chord, guitar, semitonesUp)
  const upTheNeck =
    onRecord.length > 0
      ? onRecord.toSorted((a, b) => position(a) - position(b))
      : voicingsWorkedOut(chord, guitar)
  return usualFirst(upTheNeck, chord)
}

// Frets that a text gives for a chord as a voicing of it, or undefined when
// they are not that chord. Any note of a plain chord may be the lowest, since
// players let a string ring under it. A chord of more notes than three may go
// without some, but never its root.
export function voicingAt(
  frets: Shape['frets'],
  chord: Chord,
  guitar: Guitar,
): Voicing | undefined {
  const shape = { frets, fingers: frets.map(() => undefined) }
  if (!hasOnlyNotesOf(shape, openStrings(guitar), chord)) return undefined
  const voicing = toVoicing(shape, guitar, noteNames(chord))
  const { notes, omits } = voicing
  const root = semitoneOf(chord.root)
  const bass = semitoneOf(chord.bass)
  const lowest = Math.min(...notes.map(midiNumber))
  const isWhole =
    omits.length === 0 ||
    (chord.tones.length > 3 && omits.every((tone) => semitoneOf(tone) !== root))
  return isWhole && (bass === root || modulo(lowest, 12) === bass)
    ? voicing
    : undefined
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
