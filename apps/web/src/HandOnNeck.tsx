import {
  setChordSymbol,
  type Score,
  type StaffTime,
  type TabPosition,
} from '@gakufu/core'
import { guitarHands, staffMoments, type Guitar } from '@gakufu/theory'
import { useCallback } from 'react'
import { ShapeStrip } from './chords/ShapeStrip.tsx'
import { apply } from './editor.ts'
import { Fretboard } from './Fretboard.tsx'
import { handAt, measuresAround, useHands, type Looking } from './hands.ts'
import { select } from './selection.ts'
import { update } from './store.ts'

// A guitar's neck, with the shape the hand holds at the notes shown and the
// one it goes to next, under the shapes of the measures around them.
export function HandOnNeck(props: {
  looking: Looking
  part: number
  staff: number
  guitar: Guitar
  // Where the notes shown are on the neck.
  positions: TabPosition[]
  // With none, as while the score is only viewed, nothing can be written.
  onPick: ((place: TabPosition) => void) | undefined
}) {
  const { looking, part, staff, guitar, positions, onPick } = props
  const { from, to } = looking
  const around = measuresAround(from.measure)
  const shapesIn = useCallback(
    (score: Score, first: number, end: number) =>
      guitarHands(staffMoments(score, { part, staff }, first, end), guitar),
    [part, staff, guitar],
  )
  const { hands, present, next } = useHands(looking, shapesIn)
  // Notes of several shapes selected together are shown as they are, and no
  // one shape with them.
  const isOne = present === handAt(hands, to)
  const isShownHere = ({ measure }: StaffTime) => measure < around.to
  return (
    <>
      <ShapeStrip
        hands={hands.filter(isShownHere)}
        present={present}
        next={next}
        strings={guitar.tuning.length}
        onGo={({ at }) => update((editor) => select(editor, at))}
        onWrite={
          onPick &&
          (({ at }, name) =>
            update((editor) =>
              apply(editor, (written) => setChordSymbol(written, at, name)),
            ))
        }
      />
      <Fretboard
        tuning={guitar.tuning}
        capo={guitar.capo}
        positions={positions}
        hand={isOne ? hands[present]?.places : undefined}
        next={isOne ? next?.places : undefined}
        onPick={onPick}
      />
      {onPick && <p>Press a string at a fret to put the note there.</p>}
    </>
  )
}
