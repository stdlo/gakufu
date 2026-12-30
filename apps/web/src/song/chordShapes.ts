// How a chord of a song is held, on a guitar or a piano.

import { midiNumber, STANDARD_GUITAR_TUNING, type Pitch } from '@gakufu/core'
import { shownName, type Song } from '@gakufu/song'
import {
  guitarVoicings,
  openStrings,
  parseChord,
  pianoShapes,
  soundingChord,
  type Guitar,
  type Shape,
} from '@gakufu/theory'
import { fretsText } from '../chords/GuitarDiagram.tsx'
import type { Settings } from '../settings.ts'

// Whose shapes stand over a song.
export type Shapes = Settings['songShapes']

// Whether the names of the chords are those of the shapes over the capo, as a
// guitarist reads them, or of what sounds, which is what a pianist plays.
export function namesFor(shapes: Shapes): 'shapes' | 'sounding' {
  return shapes === 'piano' ? 'sounding' : 'shapes'
}

// Whose shape a pressed chord shows. With none over the song it is a guitar's,
// which the names are for.
export function instrumentFor(shapes: Shapes): ChordShown['on'] {
  return shapes === 'piano' ? 'piano' : 'guitar'
}

// Whose shape it is, and the MIDI notes that sound.
export type ChordShown = { midis: number[] } & (
  | { on: 'guitar'; shape: Shape }
  | { on: 'piano'; pitches: Pitch[] }
)

// The most strings that shapes are looked for on. The search takes several
// times as long for each string more, and a file or a link may have twelve.
const MOST_STRINGS = 6

function onGuitar(song: Song, name: string): ChordShown | undefined {
  const { capo = 0, tuning = STANDARD_GUITAR_TUNING, shapes } = song
  const guitar: Guitar = { tuning, capo }
  const chord = parseChord(name)
  const voicings =
    chord && tuning.length <= MOST_STRINGS
      ? guitarVoicings(soundingChord(chord, guitar), guitar)
      : []
  // A shape for as many strings as the song's instrument has not is another
  // instrument's, as a ukulele's is on a guitar.
  const given = shapes?.find(
    (shape) => shape.name === name && shape.frets.length === tuning.length,
  )
  if (given) {
    const frets = given.frets.map((fret) => fret ?? undefined)
    // A sheet names no fingers, and those of a shape that is known are.
    const unnamed = { frets, fingers: frets.map(() => undefined) }
    const shape =
      voicings.find((one) => fretsText(one) === fretsText(unnamed)) ?? unnamed
    const midis = openStrings(guitar).flatMap((open, string) => {
      const fret = frets[string]
      return fret === undefined ? [] : [open + fret]
    })
    return { on: 'guitar', shape, midis }
  }
  const [usual] = voicings
  return (
    usual && {
      on: 'guitar',
      shape: usual,
      midis: usual.notes.map(midiNumber),
    }
  )
}

function onPiano(song: Song, name: string): ChordShown | undefined {
  const chord = parseChord(shownName(song, 'sounding')(name))
  const usual = chord && pianoShapes(chord)[0]
  return (
    usual && {
      on: 'piano',
      pitches: usual.pitches,
      midis: usual.pitches.map(midiNumber),
    }
  )
}

// The shape of a chord by the name the song holds it under: for a guitar the
// one the song gives, or else the usual one. It is nothing for a name that no
// shape is known for.
export function shapeOf(
  song: Song,
  name: string,
  on: ChordShown['on'],
): ChordShown | undefined {
  return on === 'guitar' ? onGuitar(song, name) : onPiano(song, name)
}
