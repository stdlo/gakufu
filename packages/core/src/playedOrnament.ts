// How an ornament is played, as the common practice has it where nothing
// else is written: a trill goes between the written note and the note
// above for as long as the note lasts, from the written note and back to
// it; a mordent goes once to the note below and an inverted mordent once
// to the note above; a turn goes through the note above, the written note,
// and the note below, and an inverted turn the other way. Each is played
// on the beat, in time taken from the note.

import type { Ornament, OrnamentKind, Pitch } from './model.ts'
import { midiNumber, NO_SHARPS_OR_FLATS, stepInKey } from './pitch.ts'

// The notes of an ornament are sixteenths, thirty-seconds, or sixty-fourths:
// the shortest of them that lasts a twelfth of a second at the tempo, so a
// slow piece has more of them to a beat and a fast one fewer: six to twelve
// a second between 45 and 180 quarter notes a minute.
const SHORTEST = 1 / 12

function noteSeconds(tempo: number): number {
  const sixteenth = 60 / tempo / 4
  return (
    [sixteenth / 4, sixteenth / 2].find((length) => length >= SHORTEST) ??
    sixteenth
  )
}

// The notes of each figure but the trill's, in steps of the staff from the
// written note. The last is held for the rest of the note.
const FIGURES: Record<Exclude<OrnamentKind, 'trill'>, number[]> = {
  mordent: [0, -1, 0],
  invertedMordent: [0, 1, 0],
  turn: [1, 0, -1, 0],
  invertedTurn: [-1, 0, 1, 0],
}

// A trill of as many notes as fit, and an odd number of them, so that it
// ends on the written note.
function trill(fits: number): number[] {
  const count = fits % 2 === 0 ? fits - 1 : fits
  return Array.from({ length: count }, (_, index) => index % 2)
}

// Which way from the written note the note is that the accidental over an
// ornament is for: a mordent's is the note below.
function signedSide(kind: OrnamentKind): number {
  return kind === 'mordent' ? -1 : 1
}

// The note the accidental over an ornament makes of the one beside the
// written note, where the ornament has an accidental.
export function signedNeighbor(
  { kind, alter }: Ornament,
  written: Pitch,
): Pitch | undefined {
  if (alter === undefined) return undefined
  return {
    ...stepInKey(written, signedSide(kind), NO_SHARPS_OR_FLATS),
    alter,
  }
}

// The note a step above or below the written one: as the accidental over
// the sign has it where it is for that note, and else as it is read where
// the written note stands.
function neighbor(
  ornament: Ornament,
  written: Pitch,
  steps: number,
  readBeside: (steps: number) => Pitch,
): Pitch {
  const signed =
    steps === signedSide(ornament.kind)
      ? signedNeighbor(ornament, written)
      : undefined
  return signed ?? readBeside(steps)
}

export type OrnamentNote = {
  // Seconds from the start of the written note.
  start: number
  length: number
  midi: number
}

// The notes an ornament makes of a note that lasts this many seconds, at
// this many quarter notes a minute. `readBeside` gives the note a number of
// steps from the written one as it is read there, by the key and the
// accidentals before it in its measure. A note too short for the figure in
// sixty-fourths is played as it is written, with none.
export function ornamentNotes(
  ornament: Ornament,
  written: Pitch,
  readBeside: (steps: number) => Pitch,
  seconds: number,
  tempo: number,
): OrnamentNote[] | undefined {
  const sixtyFourth = 60 / tempo / 16
  const least = ornament.kind === 'trill' ? 3 : FIGURES[ornament.kind].length
  let each = noteSeconds(tempo)
  while (seconds < least * each && each > sixtyFourth) each /= 2
  // Rounding must not cost a note that fits exactly.
  const fits = Math.floor(seconds / each + 1e-6)
  if (fits < least) return undefined
  const steps = ornament.kind === 'trill' ? trill(fits) : FIGURES[ornament.kind]
  return steps.map((step, index) => {
    const start = index * each
    const isLast = index === steps.length - 1
    const pitch =
      step === 0 ? written : neighbor(ornament, written, step, readBeside)
    return {
      start,
      length: isLast ? seconds - start : each,
      midi: midiNumber(pitch),
    }
  })
}
