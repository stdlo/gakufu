// Guitar shapes worked out from the tuning, for when none are on record.

import { FRETS_IN_REACH } from '@gakufu/core'
import { frettedFrets, isHoldable, type Shape } from './voicing.ts'

const HIGHEST_POSITION = 9
const MOST_SHAPES = 6

type Frets = Shape['frets']
type Place = { fret: number; string: number }

export type Search = {
  // The MIDI note each string sounds when no finger is on it.
  open: number[]
  // The notes to sound, and the lowest of them, as semitones above C.
  wanted: Set<number>
  bass: number
  // The one of them a shape may leave out, when there is one.
  spare: number | undefined
}

function fretsInReach(
  open: number,
  position: number,
  wanted: Set<number>,
): Frets {
  const reach = Array.from({ length: FRETS_IN_REACH }, (_, i) => position + i)
  const right = [0, ...reach].filter((fret) => wanted.has((open + fret) % 12))
  return [undefined, ...right]
}

// Whether the strings so far may still become a shape at a position: none is
// silent between two that sound, and four fingers reach what is pressed, the
// first of them across the position's own fret where there is more than four
// can press one by one.
function canGoOn(frets: Frets, position: number): boolean {
  const isAfterSilent =
    frets.at(-1) !== undefined &&
    frets.at(-2) === undefined &&
    frets.slice(0, -1).some((fret) => fret !== undefined)
  if (isAfterSilent) return false
  const pressed = frets.filter((fret) => fret)
  const barred = pressed.filter((fret) => fret === position)
  if (pressed.length - barred.length > 3) return false
  const barre = frets.slice(
    frets.indexOf(position),
    frets.lastIndexOf(position) + 1,
  )
  return pressed.length <= 4 || !barre.includes(0)
}

// Every way to take one choice for each string that a hand may hold at a
// position. Those it can't are dropped at the first string that rules them out,
// for with many strings there are millions of them.
function waysToHold(choices: Frets[], position: number): Frets[] {
  return choices.reduce<Frets[]>(
    (soFar, options) =>
      soFar.flatMap((frets) =>
        options
          .map((fret) => [...frets, fret])
          .filter((more) => canGoOn(more, position)),
      ),
    [[]],
  )
}

function missingNotes(frets: Frets, { open, wanted }: Search): number[] {
  const sounding = new Set(
    frets.map((fret, i) =>
      fret === undefined ? undefined : ((open[i] ?? 0) + fret) % 12,
    ),
  )
  return [...wanted].filter((note) => !sounding.has(note))
}

function soundsChord(frets: Frets, search: Search): boolean {
  const { open, wanted, bass, spare } = search
  const first = frets.findIndex((fret) => fret !== undefined)
  const last = frets.findLastIndex((fret) => fret !== undefined)
  // One string more than the chord has notes, up to four, so that a shape
  // sounds full.
  const fewestStrings = Math.min(4, wanted.size + 1)
  const strummed = frets.slice(first, last + 1)
  if (first === -1 || strummed.length < fewestStrings) return false
  // A silent string between two that sound is hard to strum past.
  if (strummed.includes(undefined)) return false
  const sounding = strummed.map(
    (fret, i) => (open[first + i] ?? 0) + (fret ?? 0),
  )
  // A chord of two notes is played on three strings, its root once more on
  // top.
  const isPowerChord =
    sounding.length === 3 && sounding[2] === (sounding[0] ?? 0) + 12
  return (
    Math.min(...sounding) % 12 === bass &&
    (wanted.size > 2 || isPowerChord) &&
    missingNotes(frets, search).every((note) => note === spare)
  )
}

// Fingers for the places to press, one to a fret where there is room, with
// the index finger across `barred` first. Undefined when four fingers
// can't hold it.
function assignFingers(
  frets: Frets,
  pressed: Place[],
  barred: Place[],
): Shape | undefined {
  const fingers: Shape['fingers'] = frets.map(() => undefined)
  for (const { string } of barred) fingers[string] = 1
  const single = pressed.filter((place) => !barred.includes(place))
  const lowest = pressed[0]?.fret ?? 0
  let finger = barred.length > 0 ? 1 : 0
  for (const [index, { fret, string }] of single.entries()) {
    const stillToPlace = single.length - index - 1
    const ownFret = Math.min(fret - lowest + 1, 4 - stillToPlace)
    finger = Math.max(finger + 1, ownFret)
    fingers[string] = finger
  }
  const shape = { frets, fingers }
  return finger <= 4 && isHoldable(shape) ? shape : undefined
}

// A finger for each place when three will do. For more, the index finger
// lies across the lowest fret if it can.
export function withFingers(frets: Frets): Shape | undefined {
  const pressed = frets
    .flatMap((fret, string) => (fret ? [{ fret, string }] : []))
    .toSorted((a, b) => a.fret - b.fret || a.string - b.string)
  const atLowest = pressed.filter(({ fret }) => fret === pressed[0]?.fret)
  const oneEach = assignFingers(frets, pressed, [])
  if (pressed.length <= 3 || atLowest.length < 2) return oneEach
  return assignFingers(frets, pressed, atLowest) ?? oneEach
}

function stringsSounding({ frets }: Shape): number {
  return frets.filter((fret) => fret !== undefined).length
}

function lowestString({ frets }: Shape): number {
  return frets.findIndex((fret) => fret !== undefined)
}

// Orders shapes at one position: one with every note first, then more
// strings, then for a chord of two notes the lower strings, then fewer to
// press down, then the shorter stretch.
function fullerThenEasier(a: Shape, b: Shape, search: Search): number {
  return (
    missingNotes(a.frets, search).length -
      missingNotes(b.frets, search).length ||
    stringsSounding(b) - stringsSounding(a) ||
    (search.wanted.size === 2 ? lowestString(a) - lowestString(b) : 0) ||
    frettedFrets(a).length - frettedFrets(b).length ||
    Math.max(...frettedFrets(a)) - Math.max(...frettedFrets(b))
  )
}

// The best shape at each position up the neck, lowest position first.
export function searchShapes(search: Search): Shape[] {
  const positions = Array.from({ length: HIGHEST_POSITION }, (_, i) => i + 1)
  return positions
    .flatMap((position) => {
      const choices = search.open.map((open) =>
        fretsInReach(open, position, search.wanted),
      )
      const [best] = waysToHold(choices, position)
        .filter((frets) => {
          const lowest = Math.min(...frettedFrets({ frets, fingers: [] }))
          // Open strings alone belong to the first position.
          return lowest === position || (position === 1 && lowest === Infinity)
        })
        .filter((frets) => soundsChord(frets, search))
        .flatMap((frets) => withFingers(frets) ?? [])
        .toSorted((a, b) => fullerThenEasier(a, b, search))
      return best ? [best] : []
    })
    .slice(0, MOST_SHAPES)
}
