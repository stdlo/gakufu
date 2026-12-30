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

// The shape a chord is held in by the name of the shape, the one the fingering
// panel shows first, or undefined for a name that no shape is known for.
export function usualShape(name: string, guitar: Guitar): Voicing | undefined {
  const chord = parseChord(name)
  if (!chord) return undefined
  return guitarVoicings(soundingChord(chord, guitar), guitar)[0]
}
