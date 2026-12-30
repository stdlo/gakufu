// The key of a song, how its strings are tuned, and how far it sounds from the
// names of its chords.

import {
  fittingKey,
  intervalForSemitones,
  pitchFromMidi,
  semitonesAboveNames,
  STANDARD_GUITAR_TUNING,
  transposeKey,
  type KeySignature,
} from '@gakufu/core/chordText'
import { chordTones } from '@gakufu/theory'
import { chordNames } from './chords.ts'
import type { Song } from './song.ts'

// How many semitones a song sounds above the names of its chords, which are of
// the shapes that are held.
export function semitonesAbove({
  capo = 0,
  tuning = STANDARD_GUITAR_TUNING,
}: Pick<Song, 'capo' | 'tuning'>): number {
  return semitonesAboveNames({ capo, tuning })
}

// A number of semitones as one from 0 to 11, which moves a key or a chord's name
// just as far.
export function inOctave(semitones: number): number {
  return ((semitones % 12) + 12) % 12
}

export function keyMoved(key: KeySignature, semitones: number): KeySignature {
  const up = inOctave(semitones)
  return up === 0 ? key : transposeKey(key, intervalForSemitones(up, key)).key
}

// The key a song sounds in: the one it gives, or else the one its chords fit.
export function keyOf(song: Song): KeySignature {
  const named = chordNames(song).flatMap((name) => chordTones(name) ?? [])
  return song.key ?? fittingKey([], named, semitonesAbove(song))
}

const C_MAJOR: KeySignature = { fifths: 0, mode: 'major' }

// The strings' names as a sheet gives them, the lowest first: "D A D G B E".
export function stringNames(tuning: number[]): string {
  return tuning
    .map((midi) => {
      const { step, alter } = pitchFromMidi(midi, C_MAJOR)
      return alter > 0 ? `${step}#` : step
    })
    .join(' ')
}
