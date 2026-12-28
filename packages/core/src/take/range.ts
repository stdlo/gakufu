// What a microphone listens for when a part is played in: the notes, which
// is what settles the octave of what it hears, and how they are sounded.

import { STANDARD_GUITAR_TUNING, type Part } from '../model.ts'
import type { Attack } from './attacks.ts'

export type Range = { lowest: number; highest: number }

// A recorder's notes are blown. A guitar's and a piano's strings are struck.
export function attackOf(part: Part): Attack {
  return part.instrument === 'recorder' ? 'blown' : 'struck'
}

// A recorder's two octaves and a second from its lowest note.
const RECORDER_LOWEST = { soprano: 72, alto: 65 }
const RECORDER_SPAN = 26
// The highest fret listened for on a guitar's top string.
const HIGHEST_FRET = 24
// A piano is heard from C2 to C7: the work of finding a pitch grows
// steeply with how low it may be, and under C2 it is more than a phone
// keeps up with.
const PIANO = { lowest: 36, highest: 96 }

export function hearingRange(part: Part): Range {
  if (part.instrument === 'recorder') {
    const lowest = RECORDER_LOWEST[part.recorder?.size ?? 'soprano']
    return { lowest, highest: lowest + RECORDER_SPAN }
  }
  if (part.instrument === 'guitar') {
    const strings = part.tuning ?? STANDARD_GUITAR_TUNING
    const capo = part.capo ?? 0
    return {
      lowest: Math.min(...strings) + capo,
      highest: Math.max(...strings) + HIGHEST_FRET,
    }
  }
  return PIANO
}
