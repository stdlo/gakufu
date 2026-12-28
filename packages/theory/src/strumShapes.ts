// The notes strummed for the chords of a chord sheet.

import {
  pitchFromMidi,
  semitonesAboveNames,
  type ChordShapes,
  type Note,
} from '@gakufu/core'
import { parseChord, transposeChord, type Chord } from './chord.ts'
import { guitarVoicings, HIGHEST_FRET, voicingAt } from './guitar.ts'
import type { Guitar } from './voicing.ts'

const NO_SHARPS_OR_FLATS = { fifths: 0, mode: 'major' } as const

// The chord that sounds when a player holds the one with this name.
export function soundingChord(chord: Chord, guitar: Guitar): Chord {
  return transposeChord(chord, semitonesAboveNames(guitar))
}

// The notes at some frets, for a chord that nothing is known of but them.
function notesAt(frets: (number | undefined)[], guitar: Guitar): Note[] {
  return guitar.tuning.flatMap((open, index) => {
    const fret = frets[index]
    if (fret === undefined) return []
    const pitch = pitchFromMidi(open + guitar.capo + fret, NO_SHARPS_OR_FLATS)
    return [{ ...pitch, string: guitar.tuning.length - index, fret }]
  })
}

export const chordShapes: ChordShapes = {
  usual(name, guitar) {
    const chord = parseChord(name)
    if (!chord) return undefined
    const [usual] = guitarVoicings(soundingChord(chord, guitar), guitar)
    return usual?.notes
  },
  given(name, frets, guitar) {
    const isOnNeck =
      frets.length === guitar.tuning.length &&
      frets.every((fret = 0) => fret + guitar.capo <= HIGHEST_FRET)
    if (!isOnNeck) return undefined
    const chord = parseChord(name)
    return chord
      ? voicingAt(frets, soundingChord(chord, guitar), guitar)?.notes
      : notesAt(frets, guitar)
  },
}
