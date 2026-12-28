// The key of a chord sheet's chords as they sound.

import { likelyKey } from '../midi/bars.ts'
import type { KeySignature } from '../model.ts'
import type { Reporter } from '../musicxml/report.ts'
import {
  intervalForSemitones,
  keyAlter,
  pitchFromMidi,
  transposeKey,
} from '../pitch.ts'

// Notes counted above C are moved up by this, so that none is below 0 when a
// guitar is tuned down.
const OCTAVE = 12

function raisedBy(tones: number[], semitones: number): number[] {
  return tones.map((tone) => tone + semitones + OCTAVE)
}

// How many of these notes a key has no place for.
function outsideKey(midis: number[], key: KeySignature): number {
  return midis.filter((midi) => {
    const { step, alter } = pitchFromMidi(midi, key)
    return keyAlter(key, step) !== alter
  }).length
}

// The key that fits the notes of a tab and those of the chords named, counted
// above C, which sound so many semitones higher.
export function fittingKey(
  tab: number[],
  named: number[],
  semitonesUp: number,
): KeySignature {
  return likelyKey([...tab, ...raisedBy(named, semitonesUp)])
}

// The key a text gives, as it sounds. Over a capo some texts give the key the
// chords are named in, and the notes are written as they sound.
export function soundingKey(
  given: KeySignature,
  named: number[],
  semitonesUp: number,
  reporter: Reporter,
): KeySignature {
  const isNamedIn =
    outsideKey(raisedBy(named, 0), given) <
    outsideKey(raisedBy(named, semitonesUp), given)
  if (!isNamedIn) return given
  reporter.changed(
    'Key signature: the text gives the key its chords are named in, so it is ' +
      'written as they sound',
    0,
  )
  return transposeKey(given, intervalForSemitones(semitonesUp, given)).key
}
