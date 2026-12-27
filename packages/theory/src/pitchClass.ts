// A note's name without its octave, and how the two fit together.

import { ACCIDENTAL_TEXT, midiNumber, type Pitch } from '@gakufu/core'

export type PitchClass = Pick<Pitch, 'step' | 'alter'>

export function pitchClassOf({ step, alter }: PitchClass): PitchClass {
  return { step, alter }
}

export function pitchClassName({ step, alter }: PitchClass): string {
  return step + ACCIDENTAL_TEXT[alter]
}

// The remainder that is never negative, which % alone can be.
export function modulo(value: number, divisor: number): number {
  return ((value % divisor) + divisor) % divisor
}

// Semitones above C, 0 to 11, so notes that sound the same are equal.
export function semitoneOf({ step, alter }: PitchClass): number {
  return modulo(midiNumber({ step, alter, octave: 0 }), 12)
}

// The pitch with this name that is the first at or above a MIDI note.
export function pitchAtOrAbove(name: PitchClass, midi: number): Pitch {
  const inOctaveZero = midiNumber({ ...pitchClassOf(name), octave: 0 })
  const octave = Math.ceil((midi - inOctaveZero) / 12)
  return { ...pitchClassOf(name), octave }
}

export function moveOctaves(pitch: Pitch, octaves: number): Pitch {
  return { ...pitch, octave: pitch.octave + octaves }
}

export function lowToHigh<T extends Pitch>(pitches: T[]): T[] {
  return pitches.toSorted((a, b) => midiNumber(a) - midiNumber(b))
}
