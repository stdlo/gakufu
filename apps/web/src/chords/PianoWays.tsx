import { midiNumber, type Instrument, type Pitch } from '@gakufu/core'
import {
  closePosition,
  fromRoot,
  movedNear,
  pianoShapes,
  pianoVoicings,
  pitchClassName,
  type Chord,
  type HandKey,
  type PianoShape,
} from '@gakufu/theory'
import { useEffect, useRef } from 'react'
import { keysText, PianoKeys } from './PianoKeys.tsx'
import { NO_OTHER_WAY, Playable } from './Playable.tsx'
import type { Reading } from './shown.ts'

const INVERSIONS = [
  'Root position',
  '1st inversion',
  '2nd inversion',
  '3rd inversion',
  '4th inversion',
  '5th inversion',
]

type Props = {
  reading: Reading
  // The notes that the keys over these show already, near which the others are
  // put.
  onKeys?: Pitch[]
  onPlay: (pitches: Pitch[], instrument: Instrument) => void
  onInsert?: ((pitches: Pitch[], instrument: Instrument) => void) | undefined
  isInPlace?: boolean
}

type Way = Omit<PianoShape, 'inversion'> & { name: string }

// A hand's fingers, after the notes it takes when the hands share a shape.
function handText(part: HandKey[], hands: PianoShape['hands']): string {
  const fingers = part.map(({ finger }) => finger).join(' ')
  if (hands === 'either') return fingers
  const notes = part.map(({ pitch }) => pitchClassName(pitch)).join(' ')
  return `${notes} with ${fingers}`
}

function handLines({ left, right, hands }: Way): string[] {
  return [`Left ${handText(left, hands)}`, `Right ${handText(right, hands)}`]
}

// How a hand lies on some keys, whichever octave it is in.
function shapeOf(pitches: Pitch[]): string {
  const midis = [...new Set(pitches.map(midiNumber))].toSorted((a, b) => a - b)
  const [lowest = 0] = midis
  return [lowest % 12, ...midis.map((midi) => midi - lowest)].join(' ')
}

// The inversions of a chord and then its wider voicings.
function waysOf(chord: Chord): Way[] {
  return [
    ...pianoShapes(chord).map(({ inversion, ...shape }) => ({
      ...shape,
      name: INVERSIONS[inversion] ?? `${inversion}th inversion`,
    })),
    ...pianoVoicings(chord),
  ]
}

// Slides the ways to the one that is written, where a row of them has it out of
// sight, as it changes.
function useWrittenInSight(written: string | undefined) {
  const list = useRef<HTMLUListElement>(null)
  useEffect(() => {
    const row = list.current?.parentElement
    const now = list.current?.querySelector('[aria-current]')
    if (!row || !now) return
    const { left, right } = now.getBoundingClientRect()
    const frame = row.getBoundingClientRect()
    if (left < frame.left || right > frame.right) {
      row.scrollLeft += left - frame.left
    }
  }, [written])
  return list
}

// The ways to play a chord on a piano, or its notes as they are where they
// have no name, each to be heard or put in the score. Beside the keys that show
// one way, all are in the order they have from the root, so that they stay where
// they are as one takes the place of another.
export function PianoWays(props: Props) {
  const { reading, onKeys, onPlay, onInsert, isInPlace = false } = props
  const { chord, pitches, isPassage } = reading
  const list = useWrittenInSight(onKeys && shapeOf(onKeys))
  const loose = closePosition(pitches)
  if (chord) {
    const played = onKeys ? fromRoot(chord) : chord
    return (
      <ul className="ways keyboards" ref={list}>
        {waysOf(played).map((way) => {
          const [left, right] = handLines(way)
          const keys = movedNear(way.pitches, onKeys ?? [])
          const isWritten = onKeys && shapeOf(keys) === shapeOf(onKeys)
          return (
            <Playable
              key={way.name}
              name={`${played.name}, ${way.name}`}
              details={[keysText(keys), left, right].join(', ')}
              onPlay={() => onPlay(keys, 'piano')}
              onInsert={
                isWritten || !onInsert
                  ? undefined
                  : () => onInsert(keys, 'piano')
              }
              isInPlace={isInPlace}
              isWritten={isWritten}
            >
              <strong>{way.name}</strong>
              <PianoKeys pitches={keys} />
              <small>
                {left}
                <br />
                {right}
              </small>
            </Playable>
          )
        })}
      </ul>
    )
  }
  if (onKeys) return <p>{NO_OTHER_WAY}</p>
  return (
    <ul className="ways keyboards">
      {isPassage ? (
        // A passage is not played or put in as one handful of keys.
        <li>
          <PianoKeys pitches={loose} />
        </li>
      ) : (
        <Playable
          name={loose.map(pitchClassName).join(' ')}
          details={keysText(loose)}
          onPlay={() => onPlay(loose, 'piano')}
          onInsert={onInsert && (() => onInsert(loose, 'piano'))}
          isInPlace={isInPlace}
        >
          <PianoKeys pitches={loose} />
        </Playable>
      )}
    </ul>
  )
}
