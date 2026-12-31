// What the fingering window shows of a hand: where in the score it is, and the
// shapes it takes around there.

import {
  cursorAt,
  type EventRef,
  type Passage,
  type Score,
  type StaffTime,
} from '@gakufu/core'
import { useMemo } from 'react'

// The shapes of so many measures are worked out and shown at a time, counted
// from the score's start, so that they stay where they are while the cursor
// goes from one to another.
const MEASURES_TOGETHER = 8

// The measures that a place is shown with: from one, up to the one before the
// other.
export function measuresAround(measure: number): { from: number; to: number } {
  const from = measure - (measure % MEASURES_TOGETHER)
  return { from, to: from + MEASURES_TOGETHER }
}

// Where the window looks: from the first event it shows to the last, and the
// passage that is played round and round, if one is.
export type Looking = {
  score: Score
  from: StaffTime
  to: StaffTime
  round: Passage | undefined
}

// Whether a time is past the end of a passage.
export function isPast({ last, to }: Passage, time: StaffTime): boolean {
  return (
    time.measure > last ||
    (time.measure === last && to !== 'end' && time.tick >= to)
  )
}

export function timeOf(score: Score, ref: EventRef): StaffTime {
  const { measure, tick } = cursorAt(score, ref)
  return { measure, tick }
}

export function isAfter(a: StaffTime, b: StaffTime): boolean {
  return a.measure > b.measure || (a.measure === b.measure && a.tick > b.tick)
}

// Which of the shapes the hand holds at a time. Before the first note it is on
// its way to the first shape.
export function handAt(hands: StaffTime[], time: StaffTime): number {
  return Math.max(
    0,
    hands.findLastIndex((hand) => !isAfter(hand, time)),
  )
}

// The shapes of the measures around what is shown, with which of them the hand
// holds there, and the one it goes to next: from the last of a passage that is
// played round and round, back to the passage's first.
export function useHands<Hand extends StaffTime>(
  { score, from, round }: Looking,
  // The shapes from one measure up to another. The same function gives the
  // same shapes, which are not worked out again.
  shapesIn: (score: Score, from: number, to: number) => Hand[],
): { hands: Hand[]; present: number; next: Hand | undefined } {
  const around = measuresAround(from.measure).from
  // One measure more, for where the hand goes from the last shape.
  const hands = useMemo(
    () => shapesIn(score, around, around + MEASURES_TOGETHER + 1),
    [shapesIn, score, around],
  )
  const present = handAt(hands, from)
  const after = hands[present + 1]
  const goesBack = round && (!after || isPast(round, after))
  const aroundStart = goesBack ? measuresAround(round.first).from : around
  const handsAtStart = useMemo(
    () =>
      aroundStart === around
        ? hands
        : shapesIn(score, aroundStart, aroundStart + MEASURES_TOGETHER + 1),
    [shapesIn, score, aroundStart, around, hands],
  )
  if (!goesBack) return { hands, present, next: after }
  const start = { measure: round.first, tick: round.from }
  const first = handsAtStart[handAt(handsAtStart, start)]
  // A passage that is one shape goes on to no other.
  const held = hands[present]
  const isHeld = first?.measure === held?.measure && first?.tick === held?.tick
  return { hands, present, next: isHeld ? undefined : first }
}
