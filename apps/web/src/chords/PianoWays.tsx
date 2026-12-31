import { midiNumber, type Instrument, type Pitch } from '@gakufu/core'
import {
  closePosition,
  pianoShapes,
  pitchClassName,
  type HandKey,
  type PianoShape,
} from '@gakufu/theory'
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
  // The notes that the keys over these show already: that way to play them is
  // left out, in any octave.
  onKeys?: Pitch[]
  onPlay: (pitches: Pitch[], instrument: Instrument) => void
  onInsert?: (pitches: Pitch[], instrument: Instrument) => void
}

// A hand's fingers, after the notes it takes when the hands share a shape.
function handText(part: HandKey[], hands: PianoShape['hands']): string {
  const fingers = part.map(({ finger }) => finger).join(' ')
  if (hands === 'either') return fingers
  const notes = part.map(({ pitch }) => pitchClassName(pitch)).join(' ')
  return `${notes} with ${fingers}`
}

function handLines({ left, right, hands }: PianoShape): string[] {
  return [`Left ${handText(left, hands)}`, `Right ${handText(right, hands)}`]
}

// How a hand lies on some keys, whichever octave it is in.
function shapeOf(pitches: Pitch[]): string {
  const midis = [...new Set(pitches.map(midiNumber))].toSorted((a, b) => a - b)
  const [lowest = 0] = midis
  return [lowest % 12, ...midis.map((midi) => midi - lowest)].join(' ')
}

// The ways to play a chord on a piano, or its notes as they are where they
// have no name, each to be heard or put in the score.
export function PianoWays(props: Props) {
  const { reading, onKeys, onPlay, onInsert } = props
  const { chord, pitches, isPassage } = reading
  const loose = closePosition(pitches)
  if (chord) {
    const shapes = pianoShapes(chord).filter(
      (shape) => !onKeys || shapeOf(shape.pitches) !== shapeOf(onKeys),
    )
    return (
      <ul className="ways keyboards">
        {shapes.map((shape) => {
          const inversion = INVERSIONS[shape.inversion]
          const [left, right] = handLines(shape)
          return (
            <Playable
              key={shape.inversion}
              name={`${chord.name}, ${inversion}`}
              details={[keysText(shape.pitches), left, right].join(', ')}
              onPlay={() => onPlay(shape.pitches, 'piano')}
              onInsert={onInsert && (() => onInsert(shape.pitches, 'piano'))}
            >
              <strong>{inversion}</strong>
              <PianoKeys pitches={shape.pitches} />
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
        >
          <PianoKeys pitches={loose} />
        </Playable>
      )}
    </ul>
  )
}
