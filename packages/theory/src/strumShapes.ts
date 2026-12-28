// The notes strummed for the chords of a chord sheet.

import {
  NO_SHARPS_OR_FLATS,
  pitchFromMidi,
  semitonesAboveNames,
  type ChordShapes,
  type Note,
} from '@gakufu/core'
import {
  chordSemitones,
  parseChord,
  transposeChord,
  type Chord,
} from './chord.ts'
import { guitarVoicings, HIGHEST_FRET, voicingAt } from './guitar.ts'
import { pitchClassOf, semitoneOf } from './pitchClass.ts'
import { toVoicing, type Guitar } from './voicing.ts'

// The chord that sounds when a player holds the one with this name.
export function soundingChord(chord: Chord, guitar: Guitar): Chord {
  return transposeChord(chord, semitonesAboveNames(guitar))
}

// Whether a chord symbol over some notes of a guitar part is the name of the
// shape that is held, and not of what sounds. It is where the two differ,
// unless the notes are those of the chord as it is named and not as it sounds.
export function namesShape(
  chord: Chord,
  notes: Note[],
  guitar: Guitar,
): boolean {
  if (semitonesAboveNames(guitar) === 0) return false
  const areIn = (tones: Set<number>) =>
    notes.every((note) => tones.has(semitoneOf(note)))
  return (
    areIn(chordSemitones(soundingChord(chord, guitar))) ||
    !areIn(chordSemitones(chord))
  )
}

// A name for every note, for a chord that nothing is known of but its frets.
const EVERY_NOTE = Array.from({ length: 12 }, (_, semitone) =>
  pitchClassOf(pitchFromMidi(semitone, NO_SHARPS_OR_FLATS)),
)

export const chordShapes: ChordShapes = {
  usual(name, guitar) {
    const chord = parseChord(name)
    if (!chord) return undefined
    const [usual] = guitarVoicings(soundingChord(chord, guitar), guitar)
    return usual?.notes
  },
  given(name, frets, guitar) {
    const isOnNeck =
      frets.length === guitar.tuning.length &&
      frets.every((fret = 0) => fret + guitar.capo <= HIGHEST_FRET)
    if (!isOnNeck) return undefined
    const chord = parseChord(name)
    if (chord)
      return voicingAt(frets, soundingChord(chord, guitar), guitar)?.notes
    const shape = { frets, fingers: frets.map(() => undefined) }
    return toVoicing(shape, guitar, EVERY_NOTE).notes
  },
}
