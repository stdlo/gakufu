import { handOf, partAt, type Pitch } from '@gakufu/core'
import { pianoHands, staffMoments } from '@gakufu/theory'
import { useMemo } from 'react'
import { HandKeys } from './chords/HandKeys.tsx'
import { handAt, measuresAround, type Looking } from './hands.ts'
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
  const { score, from, to } = looking
  const around = measuresAround(from.measure)
  const side = handOf(partAt(score, part), staff)
  const hands = useMemo(() => {
    const moments = staffMoments(
      score,
      { part, staff },
      around.from,
      around.to + 1,
    )
    return pianoHands(moments, side)
  }, [score, part, staff, side, around.from, around.to])
  const present = handAt(hands, from)
  const hand = hands[present]
  if (!hand || present !== handAt(hands, to)) return null
  return (
    <HandSection title={side === 'right' ? 'Right hand' : 'Left hand'}>
      <HandKeys
        now={notes}
        hand={hand.keys}
        next={hands[present + 1]?.keys ?? []}
      />
    </HandSection>
  )
}
