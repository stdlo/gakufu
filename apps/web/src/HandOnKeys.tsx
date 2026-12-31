import { handOf, midiNumber, partAt, type Note, type Score } from '@gakufu/core'
import {
  lowToHigh,
  pianoHands,
  staffMoments,
  type HandKey,
  type PianoShape,
} from '@gakufu/theory'
import { useCallback, type ReactNode } from 'react'
import { HandKeys } from './chords/HandKeys.tsx'
import { handAt, useHands, type Looking } from './hands.ts'
import { HandSection } from './HandSection.tsx'
import { useSettings } from './settings.ts'

// The keys of a chord's shape under one hand, or under both where neither
// reaches them all.
function keysOf(shape: PianoShape, side: 'left' | 'right'): HandKey[] {
  return shape.hands === 'both' ? [...shape.left, ...shape.right] : shape[side]
}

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
  // How a hand holds them, where they are a chord symbol's chord and not the
  // score's own notes.
  shape: PianoShape | undefined
  // Whether they are played one after another.
  isPassage: boolean
  // The other ways to play them, once they are asked for.
  ways: (() => ReactNode) | undefined
  showsWays: boolean
  onWays: () => void
  onHear: (notes: Note[]) => void
}) {
  const { looking, part, staff, isOwn, notes, shape } = props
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
  const ofChord = shape && keysOf(shape, side)
  // The score's next shape follows its own notes, and no chord looked up from a
  // symbol.
  const goesOn = !ofChord && hand !== undefined && next !== undefined
  const ofHand = side === 'right' ? 'Right hand' : 'Left hand'
  return (
    <HandSection
      title={isOwn ? ofHand : 'Piano'}
      name={props.name}
      ways={props.ways}
      waysName="Inversions"
      showsWays={props.showsWays}
      onWays={props.onWays}
      onHear={canHear ? () => props.onHear(notes) : undefined}
    >
      <HandKeys
        now={notes}
        hand={ofChord ?? hand?.keys ?? alone}
        next={goesOn ? next.keys : []}
        hasNames={showsNames}
      />
    </HandSection>
  )
}
