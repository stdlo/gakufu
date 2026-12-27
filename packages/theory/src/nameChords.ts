// The names that fit a set of notes.

import type { Pitch } from '@gakufu/core'
import { buildChord, QUALITIES, type Chord } from './chord.ts'
import {
  lowToHigh,
  pitchClassName,
  semitoneOf,
  type PitchClass,
} from './pitchClass.ts'

// Each note of the set once, lowest first, as it is spelled.
function distinct(pitches: Pitch[]): PitchClass[] {
  const bySound = new Map<number, PitchClass>()
  for (const pitch of lowToHigh(pitches)) {
    const sound = semitoneOf(pitch)
    if (!bySound.has(sound)) bySound.set(sound, pitch)
  }
  return [...bySound.values()]
}

// Every chord made of exactly these notes, over the bass given. A ninth
// lies above the rest, so a chord with its ninth in the bass is not one:
// it is named without it, as a chord over that bass.
function chordsOf(notes: PitchClass[], bass: PitchClass): Chord[] {
  const sounds = new Set(notes.map(semitoneOf))
  return QUALITIES.filter(({ degrees }) => degrees.length === sounds.size)
    .flatMap((quality) =>
      notes.map((root) => ({
        quality,
        chord: buildChord(root, quality, bass),
      })),
    )
    .filter(({ quality, chord }) =>
      chord.tones.every(
        (tone, i) =>
          sounds.has(semitoneOf(tone)) &&
          !(
            quality.degrees[i]?.endsWith('9') &&
            semitoneOf(tone) === semitoneOf(bass)
          ),
      ),
    )
    .map(({ chord }) => chord)
}

// How many of a chord's tones the notes spell another way.
function misspellings(chord: Chord, notes: PitchClass[]): number {
  const spelled = new Set(notes.map(pitchClassName))
  return chord.tones.filter((tone) => !spelled.has(pitchClassName(tone))).length
}

// The names that fit, best first: a chord over its own root comes before
// an inversion, then one spelled as the notes are, then the commoner kind.
// Notes that make no chord together may still be one over a foreign bass.
export function nameChords(pitches: Pitch[]): Chord[] {
  const notes = distinct(pitches)
  const [bass, ...upper] = notes
  if (!bass) return []
  const whole = chordsOf(notes, bass)
  const found =
    whole.length > 0 || upper.length < 3 ? whole : chordsOf(upper, bass)
  const isInverted = ({ root }: Chord) =>
    Number(semitoneOf(root) !== semitoneOf(bass))
  return found.toSorted(
    (a, b) =>
      isInverted(a) - isInverted(b) ||
      misspellings(a, notes) - misspellings(b, notes),
  )
}
