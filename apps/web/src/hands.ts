// What the fingering panel shows of a hand: where in the score it is, and the
// shapes it takes around there.

import {
  cursorAt,
  type EventRef,
  type Score,
  type StaffTime,
} from '@gakufu/core'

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

// Where the panel looks: from the first event it shows to the last.
export type Looking = { score: Score; from: StaffTime; to: StaffTime }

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
