// How to play a chord on a piano: its shapes and which fingers take them.

import { MIDDLE_C, midiNumber, type Hand, type Pitch } from '@gakufu/core'
import type { Chord } from './chord.ts'
import { chooseFingers } from './hands/pianoFingers.ts'
import type { HandKey } from './hands/pianoHands.ts'
import {
  lowToHigh,
  modulo,
  moveOctaves,
  pitchAtOrAbove,
  semitoneOf,
  type PitchClass,
} from './pitchClass.ts'

export type PianoShape = {
  // Which of the chord's tones is the lowest: 0 is root position, and -1 is over
  // a bass that is none of them.
  inversion: number
  pitches: Pitch[]
  // Each hand's share of it: the notes it takes, lowest first, with their
  // fingers.
  left: HandKey[]
  right: HandKey[]
  // Whether each hand plays the whole shape alone, or the two share it.
  hands: 'either' | 'both'
}

// Notes stacked upward, each the first of its name above the one before.
export function stackFrom(names: PitchClass[], from: number): Pitch[] {
  const pitches: Pitch[] = []
  for (const name of names) {
    const below = pitches.at(-1)
    pitches.push(pitchAtOrAbove(name, below ? midiNumber(below) + 1 : from))
  }
  return pitches
}

// The fingers that one hand holds some notes with, each with none where it
// can't.
function heldBy(hand: Hand, pitches: Pitch[]): HandKey[] {
  const keys = pitches.map((pitch) => ({ midi: midiNumber(pitch) }))
  const [fingers = []] = chooseFingers([{ keys }], hand)
  return pitches.map((pitch, index) => {
    const finger = fingers[index]
    return { pitch, ...(finger && { finger }) }
  })
}

// Whether one hand holds some notes with ease: within an octave, and a finger
// for each.
function fitsOneHand(pitches: Pitch[]): boolean {
  const midis = pitches.map(midiNumber)
  return (
    Math.max(...midis) - Math.min(...midis) <= 12 &&
    heldBy('right', pitches).every(({ finger }) => finger) &&
    heldBy('left', pitches).every(({ finger }) => finger)
  )
}

// Either hand plays a shape that one can hold. Of any other the left hand
// takes the lowest note, with its little finger, and more when the rest is
// still too much for the right hand.
export function sharedByHands(
  pitches: Pitch[],
): Pick<PianoShape, 'left' | 'right' | 'hands'> {
  const split = pitches.findIndex((_, index) =>
    fitsOneHand(pitches.slice(index)),
  )
  const upper = pitches.slice(split)
  const right = heldBy('right', upper)
  if (split === 0)
    return { left: heldBy('left', upper), right, hands: 'either' }
  const [lowest, ...others] = pitches.slice(0, split)
  const left =
    lowest && others.length === 0
      ? [{ pitch: lowest, finger: 5 as const }]
      : heldBy('left', pitches.slice(0, split))
  return { left, right, hands: 'both' }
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

export function fitsKeyboard(pitches: Pitch[]): boolean {
  const end = keyboardStart(pitches) + KEYS_SHOWN
  return pitches.every((pitch) => midiNumber(pitch) < end)
}

// The tones in root position with the lowest ones moved up an octave.
function invert(tones: PitchClass[], inversion: number): Pitch[] {
  const root = stackFrom(tones, MIDDLE_C)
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
      const pitches = stackFrom(names, MIDDLE_C)
      return { inversion, pitches, ...sharedByHands(pitches) }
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
