// The key of a chord sheet: as it is named, and as its chords sound.

import { likelyKey } from '../midi/bars.ts'
import type { KeySignature } from '../model.ts'
import type { Reporter } from '../musicxml/report.ts'
import {
  intervalForSemitones,
  keyAlter,
  parsePitchClass,
  pitchFromMidi,
  SHARP_ORDER,
  transposeKey,
} from '../pitch.ts'

// Looked up with words of the text, so these are maps: a plain object
// would also answer to "constructor".
const MODES = new Map<string, KeySignature['mode']>([
  ['', 'major'],
  ['M', 'major'],
  ['maj', 'major'],
  ['major', 'major'],
  ['m', 'minor'],
  ['min', 'minor'],
  ['minor', 'minor'],
])

// The key with a name such as "G", "F#m", or "Bb major", with any remark
// after it in parentheses passed over, as in "A (shapes G)".
export function keyNamed(name: string): KeySignature | undefined {
  const [, tonic = '', word = ''] =
    /^\s*([A-G][#b]?)\s*([A-Za-z]*)\s*(?:\([^()]*\)\s*)?$/.exec(name) ?? []
  const pitch = parsePitchClass(tonic)?.pitch
  const mode = MODES.get(word) ?? MODES.get(word.toLowerCase())
  if (!pitch || !mode) return undefined
  const fifths =
    SHARP_ORDER.indexOf(pitch.step) -
    1 +
    7 * pitch.alter -
    (mode === 'minor' ? 3 : 0)
  return Math.abs(fifths) <= 7 ? { fifths, mode } : undefined
}

// The key a line gives, as "Key: G" or "Key of F#m".
export function keyIn(line: string): KeySignature | undefined {
  const [, name] = /^\s*key\b\s*(?:of\b|:)?(.*)$/i.exec(line) ?? []
  return name === undefined ? undefined : keyNamed(name)
}

// The name of a key as a chord is named: "G", "F#m", or "Bb".
export function nameOfKey({ fifths, mode }: KeySignature): string {
  const place = fifths + 1 + (mode === 'minor' ? 3 : 0)
  const step = SHARP_ORDER[((place % 7) + 7) % 7] ?? 'C'
  const sharps = Math.floor(place / 7)
  const sign = sharps < 0 ? 'b'.repeat(-sharps) : '#'.repeat(sharps)
  return step + sign + (mode === 'minor' ? 'm' : '')
}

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

// Whether a key given for chords is the one their names are in, and not the one
// they sound in, so many semitones higher. Over a capo a text gives either.
export function isKeyOfNames(
  given: KeySignature,
  named: number[],
  semitonesUp: number,
): boolean {
  return (
    outsideKey(raisedBy(named, 0), given) <
    outsideKey(raisedBy(named, semitonesUp), given)
  )
}

// The key a text gives, as it sounds, for the notes are written as they sound.
export function soundingKey(
  given: KeySignature,
  named: number[],
  semitonesUp: number,
  reporter: Reporter,
): KeySignature {
  if (!isKeyOfNames(given, named, semitonesUp)) return given
  reporter.changed('Key signature, given as named, written as it sounds', 0)
  return transposeKey(given, intervalForSemitones(semitonesUp, given)).key
}
