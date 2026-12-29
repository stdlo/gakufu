import { setChordSymbol, type StaffTime, type TabPosition } from '@gakufu/core'
import { guitarHands, staffMoments, type Guitar } from '@gakufu/theory'
import { useMemo } from 'react'
import { ShapeStrip } from './chords/ShapeStrip.tsx'
import { apply } from './editor.ts'
import { Fretboard } from './Fretboard.tsx'
import { handAt, measuresAround, type Looking } from './hands.ts'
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
  const { score, from, to } = looking
  const around = measuresAround(from.measure)
  const hands = useMemo(() => {
    // One measure more, for where the hand goes from the last shape.
    const moments = staffMoments(
      score,
      { part, staff },
      around.from,
      around.to + 1,
    )
    return guitarHands(moments, guitar)
  }, [score, part, staff, guitar, around.from, around.to])
  const present = handAt(hands, from)
  // Notes of several shapes selected together are shown as they are, and no
  // one shape with them.
  const isOne = present === handAt(hands, to)
  const isShownHere = ({ measure }: StaffTime) => measure < around.to
  return (
    <>
      <ShapeStrip
        hands={hands.filter(isShownHere)}
        present={present}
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
        next={isOne ? hands[present + 1]?.places : undefined}
        onPick={onPick}
      />
      {onPick && <p>Press a string at a fret to put the note there.</p>}
    </>
  )
}
