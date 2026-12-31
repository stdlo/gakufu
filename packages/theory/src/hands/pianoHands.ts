// The positions a pianist's hand takes one after another: the keys that lie
// under it while it stays put, with their fingers.

import {
  handOf,
  measureMetaAt,
  midiNumber,
  partAt,
  playedTicks,
  type EventRef,
  type Hand,
  type KeySignature,
  type MeasureRef,
  type Note,
  type Pitch,
  type Score,
  type StaffTime,
} from '@gakufu/core'
import { modulo } from '../pitchClass.ts'
import { staffMoments, type Moment } from './moments.ts'
import { chooseFingers } from './pianoFingers.ts'
import { strainOf, type PianoFinger } from './reach.ts'
import { fewestRuns } from './runs.ts'

export type HandKey = { pitch: Pitch; finger?: PianoFinger }

export type PianoHand = StaffTime & {
  // The first event of the position.
  at: EventRef
  // Lowest first.
  keys: HandKey[]
}

// The fingers of a measure go on from those before it and toward those after
// it. The music this many measures away hardly changes them.
const MEASURES_AROUND = 2

// A note that is down at a moment, struck then or held from before it. Its end
// is counted from the start of the first moment's measure.
type Down = { note: Note; end: number; isHeld: boolean }

// The keys that a hand has down at a moment, lowest first, each with its
// finger. It isn't playable where a key that is struck has none.
type Hold = { moment: Moment; keys: HandKey[]; isPlayable: boolean }

// The key's own note, in semitones above C. A minor key's is three semitones
// under that of the major key with the same signature.
function tonicOf({ fifths, mode }: KeySignature): number {
  return modulo(7 * fifths - (mode === 'minor' ? 3 : 0), 12)
}

// Each key once, lowest first: struck before held, and of two notes on one key
// the one that the score gives a finger.
function eachKey(down: Down[]): Down[] {
  const byKey = Map.groupBy(
    down.toSorted(
      (a, b) =>
        Number(a.isHeld) - Number(b.isHeld) ||
        Number(!a.note.finger) - Number(!b.note.finger),
    ),
    ({ note }) => midiNumber(note),
  )
  return [...byKey]
    .toSorted(([a], [b]) => a - b)
    .flatMap(([, [first]]) => first ?? [])
}

// What is down at each moment, and whether nothing was just before it.
function downAt(
  score: Score,
  moments: Moment[],
): { down: Down[]; isAfterRest: boolean }[] {
  let down: Down[] = []
  let measure = moments[0]?.measure ?? 0
  let start = 0
  return moments.map((moment) => {
    for (; measure < moment.measure; measure += 1) {
      start += playedTicks(score, measure)
    }
    const now = start + moment.tick
    const isAfterRest = down.every(({ end }) => end < now)
    const tiedOver = new Set(
      down
        .filter(({ note, end }) => note.tieToNext && end === now)
        .map(({ note }) => midiNumber(note)),
    )
    const held = down.filter(({ end }) => end > now)
    const struck = moment.events.flatMap(({ notes, end }) =>
      notes.map((note) => ({
        note,
        end: start + end,
        isHeld: tiedOver.has(midiNumber(note)),
      })),
    )
    down = [...struck, ...held.map((note) => ({ ...note, isHeld: true }))]
    return { down: eachKey(down), isAfterRest }
  })
}

// How a hand holds each moment. A guitar's notes have the fingers of the hand
// on its neck, which say nothing of the keys.
function holdsOf(
  score: Score,
  part: number,
  moments: Moment[],
  hand: Hand,
): Hold[] {
  const isPiano = partAt(score, part).instrument === 'piano'
  const all = downAt(score, moments)
  const handfuls = all.map(({ down, isAfterRest }, index) => ({
    keys: down.map(({ note, isHeld }) => {
      const { finger } = note
      const isGiven = isPiano && finger !== undefined && finger !== 0
      return { midi: midiNumber(note), isHeld, ...(isGiven && { finger }) }
    }),
    isAfterRest,
    tonic: tonicOf(measureMetaAt(score, moments[index]?.measure ?? 0).key),
  }))
  const fingers = chooseFingers(handfuls, hand)
  return moments.map((moment, index) => {
    const keys = (all[index]?.down ?? []).flatMap(({ note, isHeld }, key) => {
      const finger = fingers[index]?.[key]
      const { step, alter, octave } = note
      // A key held from before that the hand has to let go is under it no
      // longer.
      if (isHeld && !finger) return []
      return [{ pitch: { step, alter, octave }, ...(finger && { finger }) }]
    })
    return { moment, keys, isPlayable: keys.every(({ finger }) => finger) }
  })
}

// The keys of two holds, if the hand has them all under it without moving: one
// finger to a key and one key to a finger, no farther apart than they reach.
function together(
  keys: HandKey[],
  more: HandKey[],
  hand: Hand,
): HandKey[] | undefined {
  const byKey = new Map(
    [...more, ...keys].map((key) => [midiNumber(key.pitch), key]),
  )
  const isSame = more.every(
    ({ pitch, finger }) => byKey.get(midiNumber(pitch))?.finger === finger,
  )
  const all = [...byKey].toSorted(([a], [b]) => a - b).map(([, key]) => key)
  const fromThumb = hand === 'right' ? all : all.toReversed()
  const isInReach = fromThumb.every(({ pitch, finger }, index) =>
    fromThumb
      .slice(0, index)
      .every(
        (near) =>
          near.finger &&
          finger &&
          near.finger < finger &&
          strainOf(
            near.finger,
            finger,
            Math.abs(midiNumber(pitch) - midiNumber(near.pitch)),
          ) < Infinity,
      ),
  )
  return isSame && isInReach ? all : undefined
}

// The keys under the hand that takes a hold, and after each hold that follows
// for as long as it need not move.
function underHand(holds: Hold[], start: number, hand: Hand): HandKey[][] {
  const first = holds[start]
  if (!first) return []
  const under = [first.keys]
  if (!first.isPlayable) return under
  let { keys } = first
  for (const next of holds.slice(start + 1)) {
    const more = next.isPlayable ? together(keys, next.keys, hand) : undefined
    if (!more) break
    keys = more
    under.push(keys)
  }
  return under
}

// The positions that a piano's hand takes in some of a staff's measures, from
// the first up to the one before the last given, in order. Notes that one hand
// can't hold have no fingers, but for those the score gives.
export function pianoHands(
  score: Score,
  staff: Pick<MeasureRef, 'part' | 'staff'>,
  from: number,
  to: number,
): PianoHand[] {
  const hand = handOf(partAt(score, staff.part), staff.staff)
  // A chord's name over a rest gives the hand nothing to do.
  const played = staffMoments(
    score,
    staff,
    Math.max(0, from - MEASURES_AROUND),
    to + MEASURES_AROUND,
  ).filter(({ events }) => events.some(({ notes }) => notes.length > 0))
  const holds = holdsOf(score, staff.part, played, hand).filter(
    ({ moment }) => moment.measure >= from && moment.measure < to,
  )
  const under = holds.map((_, start) => underHand(holds, start, hand))
  const starts = fewestRuns(
    holds.map(({ moment }) => moment),
    (start) => (under[start] ?? []).map((_, index) => start + index + 1),
  )
  return starts.flatMap((start, index) => {
    const moment = holds[start]?.moment
    const at = moment?.events[0]?.at
    const end = starts[index + 1] ?? holds.length
    const keys = under[start]?.[end - start - 1]
    if (!moment || !at || !keys) return []
    return [{ at, measure: moment.measure, tick: moment.tick, keys }]
  })
}
