// What is strummed for the chords of a sheet: the shape the text gives for a
// chord, or else its usual one.

import { sortLowToHigh } from '../edit.ts'
import type { KeySignature, Note } from '../model.ts'
import type { Reporter } from '../musicxml/report.ts'
import { keyAlter, midiNumber, pitchFromMidi } from '../pitch.ts'
import { isNoChord } from '../tab/chordLine.ts'
import type { Guitar } from '../tab/music.ts'
import type { GivenShape } from './shapes.ts'

// How chords are held on a guitar. A chord's name is that of the shape the
// player holds, so over a capo it sounds higher than its name.
export type ChordShapes = {
  // The notes of a chord in its usual shape, or undefined when none is known.
  usual: (name: string, guitar: Guitar) => Note[] | undefined
  // The notes of a shape a text gives for a chord, or undefined when it is not
  // that chord in this tuning.
  given: (
    name: string,
    frets: GivenShape['frets'],
    guitar: Guitar,
  ) => Note[] | undefined
}

export type Strums = Map<string, Note[]>

// The notes of each of these chords, by its name, and what is told of where
// they are from. "N.C." has none, and nor has a chord with no known shape.
export function chooseStrums(
  names: string[],
  given: GivenShape[],
  guitar: Guitar,
  shapes: ChordShapes,
  reporter: Reporter,
): Strums {
  const strums: Strums = new Map()
  const usual: string[] = []
  const unknown: string[] = []
  for (const name of new Set(names)) {
    if (isNoChord(name)) continue
    const shape = given.find((one) => one.name === name)
    const own = shape && shapes.given(name, shape.frets, guitar)
    if (shape && !own) {
      reporter.dropped(
        `Chord shape “${name} ${shape.written}”: it is not that chord in ` +
          'this tuning, so it is not used',
        0,
      )
    }
    const notes = own ?? shapes.usual(name, guitar)
    if (!notes) {
      unknown.push(name)
      continue
    }
    sortLowToHigh(notes)
    strums.set(name, notes)
    if (!shape) usual.push(name)
  }
  if (usual.length > 0) {
    reporter.changed(
      `Chord shapes: the text gives none for ${usual.join(', ')}, so the ` +
        'usual ones',
      0,
      usual.length,
    )
  }
  if (unknown.length > 0) {
    reporter.dropped(
      `Chords with no known shape: ${unknown.join(', ')}. Their names stand ` +
        'over rests',
      0,
      unknown.length,
    )
  }
  return strums
}

// The strums with each note written as the key has it, where it does.
export function inKey(strums: Strums, key: KeySignature): Strums {
  return new Map(
    [...strums].map(([name, notes]) => [
      name,
      notes.map((note) => {
        const pitch = pitchFromMidi(midiNumber(note), key)
        const isInKey = keyAlter(key, pitch.step) === pitch.alter
        return isInKey ? { ...note, ...pitch } : note
      }),
    ]),
  )
}
