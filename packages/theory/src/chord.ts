// What a chord is made of, and reading one from its symbol.

import {
  intervalForSemitones,
  parsePitchClass,
  transposePitch,
  type Interval,
  type KeySignature,
} from '@gakufu/core'
import {
  modulo,
  pitchClassName,
  pitchClassOf,
  semitoneOf,
  type PitchClass,
} from './pitchClass.ts'

export type Chord = {
  name: string
  quality: Quality
  root: PitchClass
  // The root, then the rest in the order they stack up from it.
  tones: PitchClass[]
  // The lowest note. A slash chord's bass may be none of its tones.
  bass: PitchClass
}

const DEGREES = {
  '1': { steps: 0, semitones: 0 },
  '2': { steps: 1, semitones: 2 },
  b3: { steps: 2, semitones: 3 },
  '3': { steps: 2, semitones: 4 },
  '4': { steps: 3, semitones: 5 },
  b5: { steps: 4, semitones: 6 },
  '5': { steps: 4, semitones: 7 },
  '#5': { steps: 4, semitones: 8 },
  '6': { steps: 5, semitones: 9 },
  bb7: { steps: 6, semitones: 9 },
  b7: { steps: 6, semitones: 10 },
  '7': { steps: 6, semitones: 11 },
  b9: { steps: 8, semitones: 13 },
  '9': { steps: 8, semitones: 14 },
  '#9': { steps: 8, semitones: 15 },
  '11': { steps: 10, semitones: 17 },
  '13': { steps: 12, semitones: 21 },
} satisfies Record<string, Interval>

export type Degree = keyof typeof DEGREES

// A kind of chord: every way its symbol is written after the root, the
// usual one first, and the degrees above the root that make it up.
export type Quality = { suffixes: string[]; degrees: Degree[] }

// The commonest first, which is the order names are offered in when
// several fit. A symbol is read with its parentheses taken out, so
// "m(maj7)" is found as "mmaj7". A thirteenth has no eleventh, which
// players leave out of it.
export const QUALITIES: Quality[] = [
  { suffixes: ['', 'maj', 'M'], degrees: ['1', '3', '5'] },
  { suffixes: ['m', 'min', '-'], degrees: ['1', 'b3', '5'] },
  { suffixes: ['7'], degrees: ['1', '3', '5', 'b7'] },
  { suffixes: ['m7', 'min7', '-7'], degrees: ['1', 'b3', '5', 'b7'] },
  { suffixes: ['maj7', 'M7', 'Δ', 'Δ7'], degrees: ['1', '3', '5', '7'] },
  { suffixes: ['dim', '°', 'o', 'mb5'], degrees: ['1', 'b3', 'b5'] },
  {
    suffixes: ['m7b5', 'min7b5', '-7b5', 'ø', 'ø7'],
    degrees: ['1', 'b3', 'b5', 'b7'],
  },
  { suffixes: ['dim7', '°7', 'o7'], degrees: ['1', 'b3', 'b5', 'bb7'] },
  { suffixes: ['aug', '+'], degrees: ['1', '3', '#5'] },
  { suffixes: ['sus4', 'sus'], degrees: ['1', '4', '5'] },
  { suffixes: ['sus2'], degrees: ['1', '2', '5'] },
  { suffixes: ['6'], degrees: ['1', '3', '5', '6'] },
  { suffixes: ['m6', 'min6', '-6'], degrees: ['1', 'b3', '5', '6'] },
  { suffixes: ['7sus4', '7sus'], degrees: ['1', '4', '5', 'b7'] },
  {
    suffixes: ['m(maj7)', 'mmaj7', 'mM7', 'minmaj7', '-maj7'],
    degrees: ['1', 'b3', '5', '7'],
  },
  { suffixes: ['aug7', '+7', '7#5'], degrees: ['1', '3', '#5', 'b7'] },
  {
    suffixes: ['maj7#5', 'M7#5', 'augmaj7', '+M7'],
    degrees: ['1', '3', '#5', '7'],
  },
  { suffixes: ['7b5'], degrees: ['1', '3', 'b5', 'b7'] },
  { suffixes: ['add9'], degrees: ['1', '3', '5', '9'] },
  { suffixes: ['madd9'], degrees: ['1', 'b3', '5', '9'] },
  { suffixes: ['9'], degrees: ['1', '3', '5', 'b7', '9'] },
  { suffixes: ['m9', 'min9', '-9'], degrees: ['1', 'b3', '5', 'b7', '9'] },
  { suffixes: ['maj9', 'M9'], degrees: ['1', '3', '5', '7', '9'] },
  { suffixes: ['7b9'], degrees: ['1', '3', '5', 'b7', 'b9'] },
  { suffixes: ['7#9'], degrees: ['1', '3', '5', 'b7', '#9'] },
  { suffixes: ['6/9', '69'], degrees: ['1', '3', '5', '6', '9'] },
  { suffixes: ['11'], degrees: ['1', '3', '5', 'b7', '9', '11'] },
  {
    suffixes: ['m11', 'min11', '-11'],
    degrees: ['1', 'b3', '5', 'b7', '9', '11'],
  },
  { suffixes: ['maj11', 'M11'], degrees: ['1', '3', '5', '7', '9', '11'] },
  { suffixes: ['13'], degrees: ['1', '3', '5', 'b7', '9', '13'] },
  {
    suffixes: ['m13', 'min13', '-13'],
    degrees: ['1', 'b3', '5', 'b7', '9', '13'],
  },
  { suffixes: ['maj13', 'M13'], degrees: ['1', '3', '5', '7', '9', '13'] },
  { suffixes: ['5'], degrees: ['1', '5'] },
]

// The tone a chord may be played without and still be itself: the plain
// fifth of a chord of four notes or more, which is the first note a player
// gives up. Undefined when the chord needs every tone it has.
export function spareTone({ quality, tones }: Chord): PitchClass | undefined {
  return tones.length > 3 ? tones[quality.degrees.indexOf('5')] : undefined
}

export function buildChord(
  root: PitchClass,
  quality: Quality,
  bass: PitchClass = root,
): Chord {
  const [suffix = ''] = quality.suffixes
  const name = pitchClassName(root) + suffix
  const isSlash = semitoneOf(bass) !== semitoneOf(root)
  return {
    name: isSlash ? `${name}/${pitchClassName(bass)}` : name,
    quality,
    root: pitchClassOf(root),
    tones: quality.degrees.map((degree) =>
      pitchClassOf(
        transposePitch({ ...pitchClassOf(root), octave: 4 }, DEGREES[degree]),
      ),
    ),
    bass: pitchClassOf(isSlash ? bass : root),
  }
}

// The chord a symbol such as "F#m7b5/C#" names, or undefined when it names
// none that is known here.
export function parseChord(symbol: string): Chord | undefined {
  const text = symbol.trim().replaceAll('♯', '#').replaceAll('♭', 'b')
  const root = parsePitchClass(text)
  if (!root) return undefined
  const [, written = '', bassText] =
    /^(.*?)(?:\/([A-G](?:##|bb|#|b)?))?$/.exec(text.slice(root.length)) ?? []
  const suffix = written.replaceAll(/\(([^()]+)\)/g, '$1')
  const quality = QUALITIES.find(({ suffixes }) => suffixes.includes(suffix))
  if (!quality) return undefined
  const bass = bassText ? parsePitchClass(bassText) : undefined
  return buildChord(root.pitch, quality, bass?.pitch)
}

// Every tone and the bass, as semitones above C.
export function chordSemitones(chord: Chord): Set<number> {
  return new Set([...chord.tones, chord.bass].map(semitoneOf))
}

// The same for the chord a symbol names, or undefined for text that names
// none.
export function chordTones(symbol: string): number[] | undefined {
  const chord = parseChord(symbol)
  return chord && [...chordSemitones(chord)]
}

const FIFTHS_FROM_C: Record<PitchClass['step'], number> = {
  F: -1,
  C: 0,
  G: 1,
  D: 2,
  A: 3,
  E: 4,
  B: 5,
}

// The key signature of the key a chord is home in: three flats more for a
// chord with a minor third.
function homeKey({ root, tones }: Chord): KeySignature {
  const isMinor = tones.some(
    (tone) => modulo(semitoneOf(tone) - semitoneOf(root), 12) === 3,
  )
  return {
    fifths: FIFTHS_FROM_C[root.step] + 7 * root.alter - (isMinor ? 3 : 0),
    mode: isMinor ? 'minor' : 'major',
  }
}

// How a chord moves by a number of semitones to land on the root with the
// simplest spelling: C up one is Db, and Cm up one is C#m. One that doesn't
// move keeps the spelling it has, simplest or not.
export function chordInterval(chord: Chord, semitones: number): Interval {
  return semitones === 0
    ? { steps: 0, semitones: 0 }
    : intervalForSemitones(semitones, homeKey(chord))
}

// The bass of a chord that has moved. A bass that is one of the chord's
// tones is spelled as that tone, and not by the interval, because the bass
// may have been spelled apart from the root: the B under Abdim7/B is its
// Cb, and the interval that takes Ab to C# would make it a D##. Whichever
// is chosen, a name never has a double sharp or flat for its bass.
function movedBass(
  bass: PitchClass,
  interval: Interval,
  tones: PitchClass[],
): PitchClass {
  const moved = transposePitch({ ...bass, octave: 4 }, interval)
  const asTone = tones.find((tone) => semitoneOf(tone) === semitoneOf(moved))
  const spellings = [
    ...(asTone ? [asTone] : []),
    moved,
    transposePitch(moved, { steps: 1, semitones: 0 }),
    transposePitch(moved, { steps: -1, semitones: 0 }),
  ]
  return spellings.find(({ alter }) => Math.abs(alter) < 2) ?? moved
}

export function transposeChord(chord: Chord, semitones: number): Chord {
  if (semitones === 0) return chord
  const interval = chordInterval(chord, semitones)
  const root = transposePitch({ ...chord.root, octave: 4 }, interval)
  const { tones } = buildChord(root, chord.quality)
  return buildChord(root, chord.quality, movedBass(chord.bass, interval, tones))
}
