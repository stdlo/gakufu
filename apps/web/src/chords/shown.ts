// What is played in the fingering window and in the look-up, worked out from a
// chord symbol or from notes, and moved by the look-up's own transposition.

import {
  intervalForSemitones,
  midiNumber,
  NO_SHARPS_OR_FLATS,
  transposePitch,
  type Clef,
  type Note,
  type Pitch,
} from '@gakufu/core'
import {
  chordInterval,
  lowToHigh,
  namesShape,
  nameChords,
  parseChord,
  pitchClassName,
  soundingChord,
  transposeChord,
  type Chord,
  type Guitar,
  type Shape,
} from '@gakufu/theory'

// The notes of one event. One from the score has the clef of its staff
// and the measure it is in.
export type ShownEvent = { notes: Note[]; clef?: Clef; measure?: number }

// A chord symbol of the score, which on a guitar part stands over notes of that
// guitar.
export type ScoreSymbol = { symbol: string; notes?: Note[]; guitar?: Guitar }

// A chord symbol's text, or events selected or sounding. Events that
// follow one another are a passage; any others are taken together, as
// one chord or one note.
export type Shown = ScoreSymbol | { events: ShownEvent[]; isPassage?: boolean }

export type Reading = {
  // Every name that fits, best first. A symbol has the one it says.
  names: Chord[]
  chord: Chord | undefined
  // The name of the shape held for the chord, where a capo or a tuning makes
  // it sound as another.
  heldAs?: string
  // The fret of each string for the notes a chord symbol stands over, the
  // lowest string first.
  frets?: Shape['frets']
  // The notes as they sound, low to high; none for a symbol.
  pitches: Pitch[]
  // The same notes event by event, in the score's order.
  events: ShownEvent[]
  isPassage: boolean
}

// The frets of a strum's notes, or undefined for notes that are no chord held
// on a guitar.
function fretsOf({
  notes = [],
  guitar,
}: ScoreSymbol): Shape['frets'] | undefined {
  const isHeld =
    notes.length > 1 &&
    notes.every(
      ({ string, fret }) => string !== undefined && fret !== undefined,
    )
  return isHeld
    ? guitar?.tuning.map(
        (_, index, { length }) =>
          notes.find(({ string }) => string === length - index)?.fret,
      )
    : undefined
}

function readSymbol(shown: ScoreSymbol, semitones: number): Reading {
  const { symbol, notes = [], guitar } = shown
  const named = parseChord(symbol)
  const isShape = named && guitar && namesShape(named, notes, guitar)
  const sounding = isShape ? soundingChord(named, guitar) : named
  const chord = sounding && transposeChord(sounding, semitones)
  return {
    names: chord ? [chord] : [],
    chord,
    heldAs: isShape ? transposeChord(named, semitones).name : undefined,
    frets: semitones === 0 ? fretsOf(shown) : undefined,
    pitches: [],
    events: [],
    isPassage: false,
  }
}

function readPitches(pitches: Pitch[]): Pitch[] {
  const bySound = new Map(pitches.map((pitch) => [midiNumber(pitch), pitch]))
  return lowToHigh([...bySound.values()])
}

// `pick` takes one of the names that fit, and with none it is the first.
export function readShown(
  shown: Shown,
  pick: (names: Chord[]) => Chord | undefined,
  semitones: number,
): Reading {
  if ('symbol' in shown) return readSymbol(shown, semitones)
  const written = readPitches(shown.events.flatMap((event) => event.notes))
  const names = nameChords(written)
  const chord = pick(names) ?? names[0]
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

// What it is called: a chord by its name, and notes by theirs.
export function titleOf(reading: Reading): string {
  const { chord, heldAs, pitches, events, isPassage } = reading
  if (chord) return heldAs ?? chord.name
  const [note, ...others] = pitches
  if (note && others.length === 0) return pitchClassName(note) + note.octave
  // A passage is named in the order it is played.
  const named = isPassage ? events.flatMap((event) => event.notes) : pitches
  return named.map(pitchClassName).join(' ')
}
