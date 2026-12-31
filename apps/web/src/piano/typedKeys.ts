// Musical typing: the letters of a computer's keyboard as the keys of a piano,
// as GarageBand, Logic, and Live have them. The middle row is the white keys
// from C, and the row over it the black ones between them. A key is told by its
// place, so that they lie as a piano's do whatever letters are on them.

import { useEffect, useState, useSyncExternalStore } from 'react'

declare global {
  // Only some browsers have it, and the types of the platform leave it out.
  interface Navigator {
    readonly keyboard?: {
      getLayoutMap: () => Promise<ReadonlyMap<string, string>>
    }
  }
}

// Where a key that a letter puts down is held from.
export const LETTERS = 'letters'

const PLACES = [
  ...['KeyA', 'KeyW', 'KeyS', 'KeyE', 'KeyD', 'KeyF'],
  ...['KeyT', 'KeyG', 'KeyY', 'KeyH', 'KeyU', 'KeyJ'],
  ...['KeyK', 'KeyO', 'KeyL', 'KeyP', 'Semicolon', 'Quote'],
]

// What is on each key where a browser can't say, which is as on most keyboards.
const USUAL_LETTERS = new Map(
  PLACES.map((place) => [place, place.replace('Key', '')] as const),
)
  .set('Semicolon', ';')
  .set('Quote', '’')

// The C that the first letter plays, and the C's it can be moved to, which the
// keyboard shown says.
let from = 60
let lowest = 0
let highest = 127
const listeners = new Set<() => void>()

function moveTo(c: number): void {
  const within = Math.max(lowest - (lowest % 12), Math.min(c, highest - 11))
  from = within - (within % 12)
  for (const listener of listeners) listener()
}

export function shiftTyped(octaves: 1 | -1): void {
  moveTo(from + 12 * octaves)
}

// Puts the letters over the octave a key is in, on a piano that has these keys.
export function typeNear(
  midi: number,
  range: { lowest: number; highest: number },
): void {
  ;({ lowest, highest } = range)
  moveTo(midi - (midi % 12))
}

export function useTypedFrom(): number {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => from,
  )
}

// How many keys the letters play.
export const TYPED_SPAN = PLACES.length

// The key of the piano that a key of the computer plays, if it plays one.
export function typedMidi(code: string): number | undefined {
  const place = PLACES.indexOf(code)
  const midi = from + place
  return place === -1 || midi < lowest || midi > highest ? undefined : midi
}

// The letter that plays each key from the first C, from the lowest up.
export function useKeyLetters(): string[] {
  const [letters, setLetters] =
    useState<ReadonlyMap<string, string>>(USUAL_LETTERS)
  useEffect(() => {
    navigator.keyboard?.getLayoutMap().then(setLetters, () => {
      // A page in a frame may be refused it, and says the usual letters.
    })
  }, [])
  return PLACES.map((place) => (letters.get(place) ?? '').toUpperCase())
}
