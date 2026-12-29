// What a microphone listens for when a part is played in: the notes, which
// is what settles the octave of what it hears, how many sound at once, and
// how they are sounded.

import { STANDARD_GUITAR_TUNING, type Part } from '../model.ts'
import { midiNumber } from '../pitch.ts'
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
// A piano's 88 keys.
const PIANO = { lowest: 21, highest: 108 }
// By its pitch, a piano is heard from C2 to C7: the work of finding a
// pitch grows steeply with how low it may be, and under C2 it is more
// than a phone keeps up with.
const PIANO_BY_PITCH = { lowest: 36, highest: 96 }

// The notes a part's instrument has.
export function instrumentRange(part: Part): Range {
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

// The lowest and the highest note of a part, or nothing where it has none.
function writtenRange(part: Part): Range | undefined {
  let lowest = Infinity
  let highest = -Infinity
  for (const { measures } of part.staves) {
    for (const { voices } of measures) {
      for (const { events } of voices) {
        for (const midi of events.flatMap(({ notes }) =>
          notes.map(midiNumber),
        )) {
          lowest = Math.min(lowest, midi)
          highest = Math.max(highest, midi)
        }
      }
    }
  }
  return lowest <= highest ? { lowest, highest } : undefined
}

// The notes a part's own can be moved to: those its instrument has, and as
// far past them as the part goes already, since a file that was opened may
// have notes that nobody can play.
export function editingRange(part: Part): Range {
  const range = instrumentRange(part)
  const written = writtenRange(part) ?? range
  return {
    lowest: Math.min(range.lowest, written.lowest),
    highest: Math.max(range.highest, written.highest),
  }
}

// The notes listened for when one line is followed by its pitch.
export function hearingRange(part: Part): Range {
  return part.instrument === 'piano' ? PIANO_BY_PITCH : instrumentRange(part)
}

// How many notes a part's instrument sounds at once, where a take can go
// by it: a recorder one, and a guitar one on each string. Two hands on a
// piano have no such number.
export function mostAtOnce(part: Part): number {
  if (part.instrument === 'recorder') return 1
  if (part.instrument === 'guitar') {
    return (part.tuning ?? STANDARD_GUITAR_TUNING).length
  }
  return Infinity
}
