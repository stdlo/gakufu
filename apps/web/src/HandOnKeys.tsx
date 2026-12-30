import { handOf, partAt, type Pitch, type Score } from '@gakufu/core'
import { pianoHands, staffMoments } from '@gakufu/theory'
import { useCallback } from 'react'
import { HandKeys } from './chords/HandKeys.tsx'
import { handAt, useHands, type Looking } from './hands.ts'
import { HandSection } from './HandSection.tsx'

// A piano's keys, with those that lie under the hand at the notes shown and
// those it goes to next.
export function HandOnKeys(props: {
  looking: Looking
  part: number
  staff: number
  // The notes shown, of this staff.
  notes: Pitch[]
}) {
  const { looking, part, staff, notes } = props
  const side = handOf(partAt(looking.score, part), staff)
  const shapesIn = useCallback(
    (score: Score, first: number, end: number) =>
      pianoHands(staffMoments(score, { part, staff }, first, end), side),
    [part, staff, side],
  )
  const { hands, present, next } = useHands(looking, shapesIn)
  const hand = hands[present]
  if (!hand || present !== handAt(hands, looking.to)) return null
  return (
    <HandSection title={side === 'right' ? 'Right hand' : 'Left hand'}>
      <HandKeys now={notes} hand={hand.keys} next={next?.keys ?? []} />
    </HandSection>
  )
}
