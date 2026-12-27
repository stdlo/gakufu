// What the chord panel shows, worked out from a chord symbol or from
// notes, and moved by the panel's own transposition.

import {
  intervalForSemitones,
  midiNumber,
  transposePitch,
  type Clef,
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

// The notes of one event. One from the score has the clef of its staff
// and the measure it is in.
export type ShownEvent = { notes: Note[]; clef?: Clef; measure?: number }

// A chord symbol's text, or events selected or sounding. Events that
// follow one another are a passage; any others are taken together, as
// one chord or one note.
export type Shown =
  | { symbol: string }
  | { events: ShownEvent[]; isPassage?: boolean }

export type Reading = {
  // Every name that fits, best first. A symbol has the one it says.
  names: Chord[]
  chord: Chord | undefined
  // The notes as they sound, low to high; none for a symbol.
  pitches: Pitch[]
  // The same notes event by event, in the score's order.
  events: ShownEvent[]
  isPassage: boolean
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
    return {
      names,
      chord: names[0],
      pitches: [],
      events: [],
      isPassage: false,
    }
  }
  const written = readPitches(shown.events.flatMap((event) => event.notes))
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
    events:
      semitones === 0
        ? shown.events
        : shown.events.map((event) => ({
            ...event,
            notes: event.notes.map((note) => transposePitch(note, interval)),
          })),
    isPassage: shown.isPassage ?? false,
  }
}
