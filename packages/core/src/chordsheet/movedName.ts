// A chord name moved to another key, spelled as players write it there.

import type { KeySignature, Pitch } from '../model.ts'
import {
  ACCIDENTAL_TEXT,
  keyAlter,
  midiNumber,
  NO_SHARPS_OR_FLATS,
  parsePitchClass,
  pitchFromMidi,
  transposePitch,
} from '../pitch.ts'
import { nameOfKey } from './key.ts'

// The steps of the staff from a note up to each of the twelve from it on, as
// its major scale has them. One that is not in the scale is the flat of the
// next that is.
const STEPS_UP = [0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6]

const FLAT_FIFTH = 6

function semitonesUp(from: Pitch, to: Pitch): number {
  return (((midiNumber(to) - midiNumber(from)) % 12) + 12) % 12
}

// The note so many semitones over another. Cb and Fb are written B and E, and
// so is every white key of the piano by its own letter, but for one that the
// key itself has as a sharp.
function noteAbove(from: Pitch, semitones: number, key: KeySignature): Pitch {
  const steps = STEPS_UP[semitones] ?? 0
  const pitch = transposePitch(from, { steps, semitones })
  const plain = pitchFromMidi(midiNumber(pitch), NO_SHARPS_OR_FLATS)
  const isSharpOfKey = pitch.alter === 1 && keyAlter(key, pitch.step) === 1
  return plain.alter === 0 && !isSharpOfKey ? plain : pitch
}

function nameOf({ step, alter }: Pitch): string {
  return step + ACCIDENTAL_TEXT[alter]
}

// A chord's name so many semitones higher, in the key it is then in. Its root
// is spelled by its place above the key's tonic, and its bass by its place
// above the root, as the G# of E/G#. What stands between them stays as it is,
// known or not, and so does a text that starts with no note.
export function movedChordName(
  name: string,
  semitones: number,
  key: KeySignature,
): string {
  const [, chord = name, bassName = ''] =
    /^(.+)\/([A-G](?:##|bb|[#b♯♭])?)$/.exec(name) ?? []
  const root = parsePitchClass(chord)
  const tonic = parsePitchClass(nameOfKey(key))
  if (!root || !tonic) return name
  const placed = (pitch: Pitch) =>
    noteAbove(
      tonic.pitch,
      (((semitonesUp(tonic.pitch, pitch) + semitones) % 12) + 12) % 12,
      key,
    )
  const moved = placed(root.pitch)
  const movedName = nameOf(moved) + chord.slice(root.length)
  const bass = parsePitchClass(bassName)
  if (!bass) return movedName
  const above = semitonesUp(root.pitch, bass.pitch)
  // Halfway up the octave it may be a sharp fourth as well as a flat fifth.
  const movedBass =
    above === FLAT_FIFTH ? placed(bass.pitch) : noteAbove(moved, above, key)
  return `${movedName}/${nameOf(movedBass)}`
}
