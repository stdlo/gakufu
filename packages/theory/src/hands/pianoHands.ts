// The positions a pianist's hand takes one after another: the keys that lie
// under it while it stays put, with their fingers.

import {
  midiNumber,
  staffPosition,
  type EventRef,
  type Note,
  type Pitch,
  type StaffTime,
} from '@gakufu/core'
import { fingersFor } from '../piano.ts'
import { lowToHigh } from '../pitchClass.ts'
import { ringingAt, type Moment } from './moments.ts'
import { fewestRuns } from './runs.ts'

export type HandKey = { pitch: Pitch; finger?: number }

export type PianoHand = StaffTime & {
  // The first event of the position.
  at: EventRef
  // Lowest first.
  keys: HandKey[]
}

const FINGERS = 5
const OCTAVE = 12

function notesAt(moments: Moment[], index: number): Note[] {
  const struck = moments[index]?.events ?? []
  return [...struck, ...ringingAt(moments, index)].flatMap(({ notes }) => notes)
}

// Each key once, lowest first, as the first of its notes has it.
function keysOf(notes: Note[]): Note[] {
  const byKey = Map.groupBy(notes, (note) => midiNumber(note))
  return lowToHigh([...byKey.values()].flatMap(([first]) => first ?? []))
}

function spanOf(keys: Pitch[]): number {
  const midis = keys.map(midiNumber)
  return Math.max(...midis) - Math.min(...midis)
}

// Where a position that starts at a moment may end: before the hand would
// need a sixth finger, or to reach past an octave. What is struck at once is
// under it, however far it stretches.
function* positionEnds(moments: Moment[], start: number): Generator<number> {
  let keys: Note[] = []
  for (let end = start; end < moments.length; end += 1) {
    const grown = keysOf([...keys, ...notesAt(moments, end)])
    const isReached = grown.length <= FINGERS && spanOf(grown) <= OCTAVE
    if (end > start && grown.length > keys.length && !isReached) return
    keys = grown
    yield end + 1
  }
}

// A finger for each key, the lowest first. Over five white keys side by side
// each finger has its own, and a wider hand is held as a chord's is.
function fingersOver(keys: Pitch[], hand: 'left' | 'right'): number[] {
  const [lowest] = keys
  const highest = keys.at(-1)
  if (!lowest || !highest || keys.length > FINGERS) return []
  if (staffPosition(highest) - staffPosition(lowest) >= FINGERS) {
    return fingersFor(keys)[hand]
  }
  // Counted from the thumb: up from it in the right hand, and down in the
  // left.
  const fromThumb = hand === 'right' ? keys : keys.toReversed()
  const thumb = staffPosition(hand === 'right' ? lowest : highest)
  let finger = 0
  const fingers = fromThumb.map((key, index) => {
    const own = Math.abs(staffPosition(key) - thumb) + 1
    const last = FINGERS - (keys.length - index - 1)
    finger = Math.min(Math.max(finger + 1, own), last)
    return finger
  })
  return hand === 'right' ? fingers : fingers.toReversed()
}

// The keys with the fingers the score gives. One worked out goes where the
// score has that finger on another key.
function withFingers(keys: Note[], hand: 'left' | 'right'): HandKey[] {
  const workedOut = fingersOver(keys, hand)
  return keys.map(({ finger: own, step, alter, octave }, index) => {
    const spare = workedOut[index]
    const isTaken = keys.some((key) => key.finger === spare)
    const finger = own ?? (isTaken ? undefined : spare)
    return { pitch: { step, alter, octave }, ...(finger && { finger }) }
  })
}

// The positions a piano's hand takes through some moments, in order.
export function pianoHands(
  moments: Moment[],
  hand: 'left' | 'right',
): PianoHand[] {
  // A chord's name over a rest gives the hand nothing to do.
  const played = moments.filter(({ events }) =>
    events.some(({ notes }) => notes.length > 0),
  )
  const starts = fewestRuns(played, (start) => positionEnds(played, start))
  return starts.flatMap((start, index) => {
    const run = played.slice(start, starts[index + 1])
    const [first] = run
    const at = first?.events[0]?.at
    if (!first || !at) return []
    // A key's finger is the first the score gives it in the position.
    const notes = run
      .flatMap((_, offset) => notesAt(played, start + offset))
      .toSorted((a, b) => Number(!a.finger) - Number(!b.finger))
    return [
      {
        at,
        measure: first.measure,
        tick: first.tick,
        keys: withFingers(keysOf(notes), hand),
      },
    ]
  })
}
