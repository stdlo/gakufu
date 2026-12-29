// How to play a chord on a piano: its shapes and which fingers take them.

import { midiNumber, type Pitch } from '@gakufu/core'
import type { Chord } from './chord.ts'
import {
  lowToHigh,
  modulo,
  moveOctaves,
  pitchAtOrAbove,
  semitoneOf,
  type PitchClass,
} from './pitchClass.ts'

const MIDDLE_C = 60

// One hand's share of a shape: each note it takes, lowest first, with its
// finger, 1 for the thumb to 5 for the little finger.
export type HandPart = { pitch: Pitch; finger: number }[]

export type PianoShape = {
  // How many of the lowest tones have moved up an octave: 0 is root
  // position.
  inversion: number
  pitches: Pitch[]
  left: HandPart
  right: HandPart
  // Whether each hand plays the whole shape alone, or the two share it.
  hands: 'either' | 'both'
}

// Notes stacked upward, each the first of its name above the one before.
function stack(names: PitchClass[], from: number): Pitch[] {
  const pitches: Pitch[] = []
  for (const name of names) {
    const below = pitches.at(-1)
    pitches.push(pitchAtOrAbove(name, below ? midiNumber(below) + 1 : from))
  }
  return pitches
}

// The usual fingers for a shape within an octave, by how many notes it
// has. A triad's middle finger moves with its wider gap.
export function fingersFor(pitches: Pitch[]): {
  left: number[]
  right: number[]
} {
  const [low = 0, middle = 0, high = 0] = pitches.map(midiNumber)
  switch (pitches.length) {
    case 1:
      return { left: [1], right: [1] }
    case 2:
      return { left: [5, 1], right: [1, 5] }
    case 3:
      if (high - middle > 4) return { left: [5, 3, 1], right: [1, 2, 5] }
      if (middle - low > 4) return { left: [5, 2, 1], right: [1, 3, 5] }
      return { left: [5, 3, 1], right: [1, 3, 5] }
    case 4:
      return { left: [5, 3, 2, 1], right: [1, 2, 3, 5] }
    default:
      return { left: [5, 4, 3, 2, 1], right: [1, 2, 3, 4, 5] }
  }
}

function withFingers(pitches: Pitch[], fingers: number[]): HandPart {
  return pitches.map((pitch, i) => ({ pitch, finger: fingers[i] ?? 5 }))
}

function span(pitches: Pitch[]): number {
  const midis = pitches.map(midiNumber)
  return Math.max(...midis) - Math.min(...midis)
}

// Either hand plays a shape no wider than an octave. In a wider one the
// left hand takes the lowest note, and more when the rest is still too
// wide for the right hand.
function pianoHands(
  pitches: Pitch[],
): Pick<PianoShape, 'left' | 'right' | 'hands'> {
  if (span(pitches) <= 12) {
    const { left, right } = fingersFor(pitches)
    return {
      left: withFingers(pitches, left),
      right: withFingers(pitches, right),
      hands: 'either',
    }
  }
  const split = pitches.findIndex(
    (_, i) => i > 0 && span(pitches.slice(i)) <= 12,
  )
  const lower = pitches.slice(0, split)
  const upper = pitches.slice(split)
  return {
    left: withFingers(lower, lower.length > 1 ? fingersFor(lower).left : [5]),
    right: withFingers(upper, fingersFor(upper).right),
    hands: 'both',
  }
}

const KEYS_SHOWN = 24

function keyAtOrBelow(semitone: number, midi: number): number {
  return midi - modulo(midi - semitone, 12)
}

// Where a two-octave keyboard starts to show these notes: at the C at or
// below them, or at the F when that leaves the top off.
export function keyboardStart(pitches: Pitch[]): number {
  const midis = pitches.map(midiNumber)
  const lowest = Math.min(...midis)
  const fromC = keyAtOrBelow(0, lowest)
  return Math.max(...midis) < fromC + KEYS_SHOWN
    ? fromC
    : keyAtOrBelow(5, lowest)
}

function fitsKeyboard(pitches: Pitch[]): boolean {
  const end = keyboardStart(pitches) + KEYS_SHOWN
  return pitches.every((pitch) => midiNumber(pitch) < end)
}

// The tones in root position with the lowest ones moved up an octave.
function invert(tones: PitchClass[], inversion: number): Pitch[] {
  const root = stack(tones, MIDDLE_C)
  return lowToHigh([
    ...root.slice(inversion),
    ...root.slice(0, inversion).map((pitch) => moveOctaves(pitch, 1)),
  ])
}

// Root position and every inversion, the lowest note in the octave from
// middle C. A slash chord starts with the inversion that has its bass at
// the bottom. A bass that is none of the chord's tones goes under each
// inversion that still fits on the keyboard with it.
export function pianoShapes(chord: Chord): PianoShape[] {
  const bass = semitoneOf(chord.bass)
  const hasOwnBass = chord.tones.some((tone) => semitoneOf(tone) === bass)
  return chord.tones
    .map((_, inversion) => {
      const upper = invert(chord.tones, inversion)
      const names = hasOwnBass ? upper : [chord.bass, ...upper]
      const pitches = stack(names, MIDDLE_C)
      return { inversion, pitches, ...pianoHands(pitches) }
    })
    .filter(({ pitches }) => fitsKeyboard(pitches))
    .toSorted((a, b) => Number(startsOn(b, bass)) - Number(startsOn(a, bass)))
}

function startsOn({ pitches }: PianoShape, semitone: number): boolean {
  return pitches[0] !== undefined && semitoneOf(pitches[0]) === semitone
}

// Any set of notes brought together above its lowest, each name once.
export function closePosition(pitches: Pitch[]): Pitch[] {
  const [lowest] = lowToHigh(pitches)
  if (!lowest) return []
  const from = midiNumber(lowest)
  const bySound = new Map(
    pitches.map((pitch) => [semitoneOf(pitch), pitchAtOrAbove(pitch, from)]),
  )
  return lowToHigh([...bySound.values()])
}
