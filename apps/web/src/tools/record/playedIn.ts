// The take that was played into an open score, on its way from the score to
// where it is put right, and back.

import {
  measureMetaAt,
  takeBars,
  TICKS_PER_QUARTER,
  type Score,
  type VoiceRef,
} from '@gakufu/core'
import type { Take } from './takes.ts'

export type PlayedIn = {
  take: Take
  // What there is to say about it, in words.
  why: string | undefined
  // The score as it is, and where the take goes in it.
  score: Score
  at: VoiceRef
  // Whether it goes to one staff of a piano, or to both.
  hands: 'staff' | 'hands'
  // Puts the score with the take in it in the place of the one that is open, or
  // says why that can't be.
  put: (score: Score) => string | undefined
}

let playedIn: PlayedIn | undefined

export function getPlayedIn(): PlayedIn | undefined {
  return playedIn
}

export function setPlayedIn(next: PlayedIn | undefined): void {
  playedIn = next
}

// How many quarters a take goes on for before the first beat of a whole measure,
// which is the length of the pickup it starts in, if it does.
export function pickupQuarters(score: Score, measure: number): number {
  if (!measureMetaAt(score, measure).pickup) return 0
  const [bar] = takeBars(score, measure, 0)
  return bar ? (bar.end - bar.start) / TICKS_PER_QUARTER : 0
}
