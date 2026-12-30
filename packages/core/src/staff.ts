// Where pitches sit on a staff, and where notes sit on a guitar's neck.

import type { Clef, KeySignature, Note, Pitch } from './model.ts'
import { keyAlter, midiNumber, staffPosition, STEPS } from './pitch.ts'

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

// How many octaves from where its staff shows them a clef's notes sound.
export const CLEF_SOUNDS: Record<Clef, number> = {
  treble: 0,
  bass: 0,
  treble8vb: -1,
  treble8va: 1,
}

export type TabPosition = { string: number; fret: number }

// The highest fret a guitar has, counted from the nut.
export const HIGHEST_FRET = 24

// Where each note of an event is played on the neck: the place the note
// carries, or else the free string that gives it the lowest fret. String
// 1 is the highest. A note no free string can reach gets no place.
export function tabPositions(
  notes: Note[],
  tuning: number[],
  capo = 0,
): (TabPosition | undefined)[] {
  const taken = new Set<number>()
  for (const note of notes) {
    if (note.string !== undefined && note.fret !== undefined) {
      taken.add(note.string)
    }
  }
  return notes.map((note) => {
    if (note.string !== undefined && note.fret !== undefined) {
      return { string: note.string, fret: note.fret }
    }
    let best: TabPosition | undefined
    tuning.forEach((open, index) => {
      const string = tuning.length - index
      const fret = midiNumber(note) - open - capo
      if (fret < 0 || fret + capo > HIGHEST_FRET || taken.has(string)) return
      if (!best || fret < best.fret) best = { string, fret }
    })
    if (best) taken.add(best.string)
    return best
  })
}
