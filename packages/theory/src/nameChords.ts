// The names that fit a set of notes.

import type { Pitch } from '@gakufu/core'
import { buildChord, QUALITIES, spareTone, type Chord } from './chord.ts'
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

// A ninth, eleventh, or thirteenth lies above the rest of its chord, so a
// chord with one in the bass is not that chord: it is named without it, as
// a chord over that bass.
function hasExtensionInBass({ quality, tones, bass }: Chord): boolean {
  return tones.some(
    (tone, i) =>
      /(9|11|13)$/.test(quality.degrees[i] ?? '') &&
      semitoneOf(tone) === semitoneOf(bass),
  )
}

// Every kind of chord on each of these notes, over the bass given.
function candidatesOn(notes: PitchClass[], bass: PitchClass): Chord[] {
  return QUALITIES.flatMap((quality) =>
    notes.map((root) => buildChord(root, quality, bass)),
  ).filter((chord) => !hasExtensionInBass(chord))
}

function isMadeOf(tones: PitchClass[], notes: PitchClass[]): boolean {
  const sounds = new Set(notes.map(semitoneOf))
  return (
    tones.length === sounds.size &&
    tones.every((tone) => sounds.has(semitoneOf(tone)))
  )
}

// Every chord made of exactly these notes.
function chordsOf(notes: PitchClass[], bass: PitchClass): Chord[] {
  return candidatesOn(notes, bass).filter(({ tones }) => isMadeOf(tones, notes))
}

// Every seventh chord that these notes make when it goes without its
// fifth. A sixth or a ninth is too easily another chord to be told without
// it: C, D, E, and F would be a Dm9.
function seventhsWithNoFifth(notes: PitchClass[], bass: PitchClass): Chord[] {
  return candidatesOn(notes, bass).filter((chord) => {
    const spare = spareTone(chord)
    return (
      spare !== undefined &&
      chord.tones.length === 4 &&
      chord.quality.degrees.some((degree) => degree.endsWith('7')) &&
      isMadeOf(
        chord.tones.filter((tone) => tone !== spare),
        notes,
      )
    )
  })
}

// How many of a chord's tones the notes spell another way.
function misspellings(chord: Chord, notes: PitchClass[]): number {
  const spelled = new Set(notes.map(pitchClassName))
  return chord.tones.filter((tone) => !spelled.has(pitchClassName(tone))).length
}

// The names that fit, best first: one spelled as the notes are comes first,
// for in a chord of even steps, such as an augmented triad, the spelling is
// all that tells which note is the root. Then a chord over its own root comes
// before an inversion, and then the commoner kind.
// Notes that make no chord together may still be a seventh with no fifth,
// or a chord over a foreign bass.
export function nameChords(pitches: Pitch[]): Chord[] {
  const notes = distinct(pitches)
  const [bass, ...upper] = notes
  if (!bass) return []
  const found =
    [chordsOf(notes, bass), seventhsWithNoFifth(notes, bass)].find(
      (chords) => chords.length > 0,
    ) ?? (upper.length < 3 ? [] : chordsOf(upper, bass))
  const isInverted = ({ root }: Chord) =>
    Number(semitoneOf(root) !== semitoneOf(bass))
  return found.toSorted(
    (a, b) =>
      misspellings(a, notes) - misspellings(b, notes) ||
      isInverted(a) - isInverted(b),
  )
}
