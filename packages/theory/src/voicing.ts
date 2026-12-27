// One way to hold a chord, or a single note, on a guitar's neck.

import type { Note } from '@gakufu/core'
import { pitchAtOrAbove, semitoneOf, type PitchClass } from './pitchClass.ts'

export type Guitar = {
  // The MIDI note of each open string, lowest string first.
  tuning: number[]
  capo: number
}

// What each string does, lowest string first. Frets count from the capo,
// 0 is an open string, and a string with no fret is not played. Fingers
// are 1 for the index finger to 4 for the little finger; an open string
// has none.
export type Shape = {
  frets: (number | undefined)[]
  fingers: (number | undefined)[]
}

export type Voicing = Shape & {
  // What sounds, each note with its string and fret.
  notes: Note[]
  // Tones of the chord this shape leaves out.
  omits: PitchClass[]
}

// One finger across several strings, counted from 0 at the lowest string.
export type Barre = { finger: number; fret: number; from: number; to: number }

export function openStrings({ tuning, capo }: Guitar): number[] {
  return tuning.map((open) => open + capo)
}

// The frets a finger presses, so neither open nor silent strings.
export function frettedFrets({ frets }: Shape): number[] {
  return frets.flatMap((fret) => (fret ? [fret] : []))
}

export function barres({ frets, fingers }: Shape): Barre[] {
  return [1, 2, 3, 4].flatMap((finger) => {
    const from = fingers.indexOf(finger)
    const to = fingers.lastIndexOf(finger)
    const fret = frets[from]
    return fret === undefined || from === to ? [] : [{ finger, fret, from, to }]
  })
}

// A hand can hold a shape when every pressed string has a finger, no
// finger is on two frets, a higher finger is never on a lower fret, and no
// string under a barre has to ring open or at a lower fret.
export function isHoldable(shape: Shape): boolean {
  const { frets, fingers } = shape
  const everyPressedStringHasFinger = frets.every(
    (fret, string) => Boolean(fret) === Boolean(fingers[string]),
  )
  const placed = fingers
    .flatMap((finger, string) => (finger ? [{ finger, string }] : []))
    .map(({ finger, string }) => ({ finger, fret: frets[string] ?? 0 }))
  const fingersAreInOrder = placed.every((one) =>
    placed.every((other) =>
      one.finger === other.finger
        ? one.fret === other.fret
        : one.finger < other.finger === one.fret <= other.fret ||
          one.fret === other.fret,
    ),
  )
  const barresAreClear = barres(shape).every(({ fret, from, to }) =>
    frets.slice(from, to + 1).every((other) => (other ?? fret) >= fret),
  )
  return everyPressedStringHasFinger && fingersAreInOrder && barresAreClear
}

export function toVoicing(
  shape: Shape,
  guitar: Guitar,
  names: PitchClass[],
): Voicing {
  const open = openStrings(guitar)
  const notes = shape.frets.flatMap((fret, index): Note[] => {
    const openString = open[index]
    if (fret === undefined || openString === undefined) return []
    const midi = openString + fret
    const name = names.find((candidate) => semitoneOf(candidate) === midi % 12)
    if (!name) throw new RangeError(`No name was given for MIDI note ${midi}`)
    return [
      { ...pitchAtOrAbove(name, midi), string: open.length - index, fret },
    ]
  })
  const sounding = new Set(notes.map(semitoneOf))
  return {
    frets: shape.frets,
    fingers: shape.fingers,
    notes,
    omits: names.filter((name) => !sounding.has(semitoneOf(name))),
  }
}
