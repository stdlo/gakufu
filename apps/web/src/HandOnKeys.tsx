import { handOf, midiNumber, partAt, type Note, type Score } from '@gakufu/core'
import { lowToHigh, pianoHands, staffMoments } from '@gakufu/theory'
import { useCallback, type ReactNode } from 'react'
import { HandKeys } from './chords/HandKeys.tsx'
import { handAt, useHands, type Looking } from './hands.ts'
import { HandSection } from './HandSection.tsx'
import { useSettings } from './settings.ts'

// A piano's keys, with those that lie under the hand at the notes shown and
// those it goes to next. Notes that the hand moves between are marked alone.
export function HandOnKeys(props: {
  name: string | undefined
  looking: Looking
  part: number
  staff: number
  // Whether the staff is a piano's, whose hand it then is.
  isOwn: boolean
  // The notes shown, of this staff.
  notes: Note[]
  // Whether they are played one after another.
  isPassage: boolean
  octaves: number
  // The other ways to play them, once they are asked for.
  ways: (() => ReactNode) | undefined
  onHear: (notes: Note[]) => void
}) {
  const { looking, part, staff, isOwn, notes, octaves } = props
  const showsNames = useSettings().panelNames === 'shown'
  const side = handOf(partAt(looking.score, part), staff)
  const shapesIn = useCallback(
    (score: Score, first: number, end: number) =>
      pianoHands(staffMoments(score, { part, staff }, first, end), side),
    [part, staff, side],
  )
  const { hands, present, next } = useHands(looking, shapesIn)
  const hand =
    present === handAt(hands, looking.to) ? hands[present] : undefined
  const byKey = new Map(notes.map((note) => [midiNumber(note), note]))
  const alone = lowToHigh([...byKey.values()]).map((pitch) => ({ pitch }))
  const canHear = notes.length > 0 && !props.isPassage
  const ofHand = side === 'right' ? 'Right hand' : 'Left hand'
  return (
    <HandSection
      title={isOwn ? ofHand : 'Piano'}
      name={props.name}
      ways={props.ways}
      hasNames
      onHear={canHear ? () => props.onHear(notes) : undefined}
    >
      <HandKeys
        now={notes}
        hand={hand?.keys ?? alone}
        next={(hand && next?.keys) ?? []}
        octaves={octaves}
        hasNames={showsNames}
      />
    </HandSection>
  )
}
