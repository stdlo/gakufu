// The shapes a chord's name stands for on a guitar.

import { semitonesAboveNames, type Note } from '@gakufu/core'
import {
  chordSemitones,
  parseChord,
  transposeChord,
  type Chord,
} from './chord.ts'
import { guitarVoicings } from './guitar.ts'
import { semitoneOf } from './pitchClass.ts'
import type { Guitar, Voicing } from './voicing.ts'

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

// The most strings that the shapes of a whole song's or score's chords are
// looked for on. The search takes several times as long for each string more,
// and a file or a link may have twelve.
const MOST_STRINGS = 6

// The most names that shapes are looked for by at once. Each takes a while to
// find, and a file or a link may name thousands of chords.
export const MOST_NAMES = 200

// The shapes a chord is held in by the name of the shape, as the fingering panel
// shows them, the usual one first. A name that no shape is known for has none.
export function shapesNamed(name: string, guitar: Guitar): Voicing[] {
  const chord = parseChord(name)
  return chord && guitar.tuning.length <= MOST_STRINGS
    ? guitarVoicings(soundingChord(chord, guitar), guitar)
    : []
}

// The usual shape of each of some chords, by its name.
export function usualShapes(
  names: string[],
  guitar: Guitar,
): Map<string, Voicing> {
  return new Map(
    names.slice(0, MOST_NAMES).flatMap((name) => {
      const [usual] = shapesNamed(name, guitar)
      return usual ? [[name, usual]] : []
    }),
  )
}
