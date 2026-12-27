import type { Instrument, Pitch } from '@gakufu/core'
import {
  closePosition,
  pianoShapes,
  pitchClassName,
  type HandPart,
  type PianoShape,
} from '@gakufu/theory'
import { useState } from 'react'
import { keysText, PianoKeys } from './PianoKeys.tsx'
import { Playable } from './Playable.tsx'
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
  onPlay: (pitches: Pitch[], instrument: Instrument) => void
  onInsert?: (pitches: Pitch[], instrument: Instrument) => void
}

// A hand's fingers, after the notes it takes when the hands share a shape.
function handText(part: HandPart, hands: PianoShape['hands']): string {
  const fingers = part.map(({ finger }) => finger).join(' ')
  if (hands === 'either') return fingers
  const notes = part.map(({ pitch }) => pitchClassName(pitch)).join(' ')
  return `${notes} with ${fingers}`
}

function handLines({ left, right, hands }: PianoShape): string[] {
  return [`Left ${handText(left, hands)}`, `Right ${handText(right, hands)}`]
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
                <PianoKeys pitches={shape.pitches} showNames={showNames} />
                <small>
                  {left}
                  <br />
                  {right}
                </small>
              </Playable>
            )
          })
        ) : reading.isPassage ? (
          // A passage is not played or put in as one handful of keys.
          <li>
            <PianoKeys pitches={loose} showNames={showNames} />
          </li>
        ) : (
          <Playable
            name={loose.map(pitchClassName).join(' ')}
            details={keysText(loose)}
            onPlay={() => onPlay(loose, 'piano')}
            onInsert={onInsert && (() => onInsert(loose, 'piano'))}
          >
            <PianoKeys pitches={loose} showNames={showNames} />
          </Playable>
        )}
      </ul>
    </section>
  )
}
