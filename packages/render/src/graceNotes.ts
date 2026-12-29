// The small notes before a note, drawn by VexFlow's group of grace notes:
// one alone as a small eighth, several as small sixteenths under one beam,
// with a stroke through the stem of an acciaccatura and the slur to the
// note where there is one.

import {
  tabPositions,
  type Clef,
  type GraceNotes,
  type Pitch,
} from '@gakufu/core'
import {
  Accidental as AccidentalSign,
  GraceNote,
  GraceNoteGroup,
  GraceTabNote,
  Stem,
  type StaveNote,
  type TabNote,
} from 'vexflow/bravura'
import type { Accidental } from './accidentals.ts'
import { vexClef } from './clefs.ts'
import { keyOf, signOf } from './staveNote.ts'

// Adds the small notes before a drawn note. Their stems go up, and down
// only for the lower of two voices, whichever way the note's own goes.
export function addGraceNotes(
  note: StaveNote,
  grace: GraceNotes,
  clef: Clef,
  isLowerVoice: boolean,
  accidentals: Accidental[],
): void {
  const isBeamed = grace.pitches.length > 1
  const small = grace.pitches.map((pitch, index) => {
    const drawn = new GraceNote({
      keys: [keyOf(pitch, clef)],
      duration: isBeamed ? '16' : '8',
      slash: grace.slashed === true,
      clef: vexClef(clef),
      stemDirection: isLowerVoice ? Stem.DOWN : Stem.UP,
    })
    const accidental = accidentals[index]
    if (accidental) {
      const sign = new AccidentalSign(signOf(pitch.alter))
      if (accidental === 'courtesy') sign.setAsCautionary()
      drawn.addModifier(sign, 0)
    }
    return drawn
  })
  const group = new GraceNoteGroup(small, grace.slurred === true)
  if (isBeamed) group.beamNotes()
  note.addModifier(group, 0)
}

// Where a small note is played on the neck: on the string of the note it
// leads to, where that string can play it, as a finger hammered on or
// pulled off does, and else on the free string that gives it the lowest
// fret.
function fretOf(
  pitch: Pitch,
  string: number,
  tuning: number[],
  capo: number | undefined,
): { str: number; fret: number } | undefined {
  const open = tuning[tuning.length - string]
  const [onString] =
    open === undefined ? [] : tabPositions([pitch], [open], capo)
  if (onString) return { str: string, fret: onString.fret }
  const [elsewhere] = tabPositions([pitch], tuning, capo)
  return elsewhere && { str: elsewhere.string, fret: elsewhere.fret }
}

// Adds the small notes before a note of a tablature as small frets, with
// the slur to the note where there is one. `string` is the string of the
// note's top note. A small note the neck cannot play has no fret.
export function addGraceFrets(
  note: TabNote,
  grace: GraceNotes,
  string: number,
  tuning: number[],
  capo: number | undefined,
): void {
  const small = grace.pitches.flatMap((pitch) => {
    const position = fretOf(pitch, string, tuning, capo)
    return position
      ? [new GraceTabNote({ positions: [position], duration: '8' })]
      : []
  })
  if (small.length === 0) return
  note.addModifier(new GraceNoteGroup(small, grace.slurred === true), 0)
}
