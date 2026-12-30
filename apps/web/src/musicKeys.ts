// What the keys are called.

import type { KeySignature } from '@gakufu/core'

// The keynotes, each a fifth over the one before: a major key's by its flats
// or sharps from seven flats on, and a minor key's three further along.
const KEYNOTES = [
  'C♭',
  'G♭',
  'D♭',
  'A♭',
  'E♭',
  'B♭',
  'F',
  'C',
  'G',
  'D',
  'A',
  'E',
  'B',
  'F♯',
  'C♯',
  'G♯',
  'D♯',
  'A♯',
]

// The major keys from seven flats to seven sharps.
export const MAJOR_KEYS = KEYNOTES.slice(0, 15)

export function nameOfKey({ fifths, mode }: KeySignature): string {
  return `${KEYNOTES[fifths + (mode === 'major' ? 7 : 10)]} ${mode}`
}
