import type { Instrument, Pitch } from '@gakufu/core'
import {
  closePosition,
  pianoShapes,
  pitchClassName,
  type HandPart,
  type PianoShape,
} from '@gakufu/theory'
import { useState } from 'react'
import { PianoKeys } from './PianoKeys.tsx'
import { Playable } from './Playable.tsx'
import type { Reading } from './shown.ts'

const INVERSIONS = [
  'Root position',
  '1st inversion',
  '2nd inversion',
  '3rd inversion',
  '4th inversion',
]

type Props = {
  reading: Reading
  onPlay: (pitches: Pitch[], instrument: Instrument) => void
  onInsert: (pitches: Pitch[], instrument: Instrument) => void
}

// A hand's fingers, after the notes it takes when the hands share a shape.
function handText(part: HandPart, hands: PianoShape['hands']): string {
  const fingers = part.map(({ finger }) => finger).join(' ')
  if (hands === 'either') return fingers
  const notes = part.map(({ pitch }) => pitchClassName(pitch)).join(' ')
  return `${notes} with ${fingers}`
}

function Hands({ shape }: { shape: PianoShape }) {
  return (
    <small>
      Left {handText(shape.left, shape.hands)}
      <br />
      Right {handText(shape.right, shape.hands)}
    </small>
  )
}

export function PianoSection({ reading, onPlay, onInsert }: Props) {
  const [showNames, setShowNames] = useState(true)
  const { chord, pitches } = reading
  const loose = closePosition(pitches)
  return (
    <section aria-label="Piano">
      <header>
        <h3>Piano</h3>
        <button
          aria-pressed={showNames}
          onClick={() => setShowNames(!showNames)}
        >
          Note names
        </button>
      </header>
      <ul className="keyboards">
        {chord ? (
          pianoShapes(chord).map((shape) => {
            const inversion = INVERSIONS[shape.inversion]
            return (
              <Playable
                key={shape.inversion}
                name={`${chord.name}, ${inversion}`}
                onPlay={() => onPlay(shape.pitches, 'piano')}
                onInsert={() => onInsert(shape.pitches, 'piano')}
              >
                <strong>{inversion}</strong>
                <PianoKeys pitches={shape.pitches} showNames={showNames} />
                <Hands shape={shape} />
              </Playable>
            )
          })
        ) : (
          <Playable
            name={loose.map(pitchClassName).join(' ')}
            onPlay={() => onPlay(loose, 'piano')}
            onInsert={() => onInsert(loose, 'piano')}
          >
            <PianoKeys pitches={loose} showNames={showNames} />
          </Playable>
        )}
      </ul>
    </section>
  )
}
