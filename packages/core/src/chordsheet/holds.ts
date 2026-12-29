// Telling a chord sheet from any other text.

import { plainLines, TabError } from '../tab/systems.ts'
import { hasChord, readLine } from './lines.ts'

// The notes of the chord with this name, as semitones above C, or undefined
// for a name that is no chord's.
export type ChordTones = (name: string) => number[] | undefined

// Whether a text has chord names over or among its words.
export function holdsChordSheet(text: string, chordTones: ChordTones): boolean {
  const isChordName = (name: string) => chordTones(name) !== undefined
  try {
    return plainLines(text).some((line) =>
      hasChord(readLine(line, isChordName)),
    )
  } catch (error) {
    if (error instanceof TabError) return false
    throw error
  }
}
