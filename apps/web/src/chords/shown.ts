// What the chord panel shows, worked out from a chord symbol or from
// notes, and moved by the panel's own transposition.

import {
  intervalForSemitones,
  midiNumber,
  transposePitch,
  type KeySignature,
  type Note,
  type Pitch,
} from '@gakufu/core'
import {
  chordInterval,
  lowToHigh,
  nameChords,
  parseChord,
  transposeChord,
  type Chord,
} from '@gakufu/theory'

// A chord symbol's text, or the notes selected or sounding. One note alone
// is shown as a note. Notes selected one event after another are a
// passage, and `run` has them event by event.
export type Shown = { symbol: string } | { pitches: Pitch[]; run?: Note[][] }

export type Reading = {
  // Every name that fits, best first. A symbol has the one it says.
  names: Chord[]
  chord: Chord | undefined
  // The notes as they sound, low to high; none for a symbol.
  pitches: Pitch[]
  // A passage's notes, one event after another; none for anything else.
  run: Note[][]
}

const NO_SHARPS_OR_FLATS: KeySignature = { fifths: 0, mode: 'major' }

function readPitches(pitches: Pitch[]): Pitch[] {
  const bySound = new Map(pitches.map((pitch) => [midiNumber(pitch), pitch]))
  return lowToHigh([...bySound.values()])
}

export function readShown(
  shown: Shown,
  picked: number,
  semitones: number,
): Reading {
  if ('symbol' in shown) {
    const chord = parseChord(shown.symbol)
    const names = chord ? [transposeChord(chord, semitones)] : []
    return { names, chord: names[0], pitches: [], run: [] }
  }
  const written = readPitches(shown.pitches)
  const names = nameChords(written)
  const chord = names[picked] ?? names[0]
  const interval = chord
    ? chordInterval(chord, semitones)
    : intervalForSemitones(semitones, NO_SHARPS_OR_FLATS)
  return {
    names: names.map((name) => transposeChord(name, semitones)),
    chord: chord && transposeChord(chord, semitones),
    pitches: written.map((pitch) => transposePitch(pitch, interval)),
    // Notes left where they are keep the strings and frets they carry.
    run: (shown.run ?? []).map((event) =>
      semitones === 0
        ? event
        : event.map((note) => transposePitch(note, interval)),
    ),
  }
}
