// Where pitches sit on a staff.

import type { Clef, KeySignature, Pitch } from './model.ts'
import { keyAlter, staffPosition, STEPS } from './pitch.ts'

// The staff position of each clef's top line, by the pitch that sounds
// there. A guitar's clef sounds an octave below the treble clef, and a
// soprano recorder's an octave above it.
const TOP_LINE: Record<Clef, number> = {
  treble: staffPosition({ step: 'F', octave: 5 }),
  bass: staffPosition({ step: 'A', octave: 3 }),
  treble8vb: staffPosition({ step: 'F', octave: 4 }),
  treble8va: staffPosition({ step: 'F', octave: 6 }),
}

// How far below a staff's top line a pitch is drawn, in half spaces: 0 is
// the top line, 8 the bottom line, and a negative number is above the
// staff.
export function staffLine(
  clef: Clef,
  pitch: Pick<Pitch, 'step' | 'octave'>,
): number {
  return TOP_LINE[clef] - staffPosition(pitch)
}

// The pitch drawn that many half spaces below a staff's top line, with
// the sharp or flat its key gives it.
export function pitchAtStaffLine(
  clef: Clef,
  halfSpaces: number,
  key: KeySignature,
): Pitch {
  const position = TOP_LINE[clef] - halfSpaces
  const step = STEPS[((position % 7) + 7) % 7]
  if (!step) throw new RangeError(`No step at staff position ${position}`)
  return { step, alter: keyAlter(key, step), octave: Math.floor(position / 7) }
}

// Where a slash is on its staff, in half spaces below the top line: on the
// middle line, or where the staff has two voices, over the notes of the lower
// one or under those of the upper.
export function slashLine(voice: number, voices: number): number {
  if (voices < 2) return 4
  return voice === 0 ? -1 : 9
}

// How many octaves from where its staff shows them a clef's notes sound.
export const CLEF_SOUNDS: Record<Clef, number> = {
  treble: 0,
  bass: 0,
  treble8vb: -1,
  treble8va: 1,
}
