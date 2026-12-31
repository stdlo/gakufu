import type { GuitarHand } from '@gakufu/theory'
import { useEffect, useRef } from 'react'
import { keepFocus } from '../keepFocus.ts'
import { SmallShape, shapeText } from './SmallShape.tsx'

type Props = {
  hands: GuitarHand[]
  // The one the hand holds now.
  present: GuitarHand | undefined
  // The one it goes to next, which may be another measures' and not here.
  next: GuitarHand | undefined
  // How many strings the guitar has.
  strings: number
  onGo: (hand: GuitarHand) => void
  // With none, a name that is worked out can't be written in the score.
  onWrite: ((hand: GuitarHand, name: string) => void) | undefined
}

// The shapes of some measures in order, small and with their names. A press
// on one goes to it. A name that the score doesn't have is in parentheses,
// or while editing on a button that writes it. Notes that no hand can hold
// together say so in place of a name.
export function ShapeStrip(props: Props) {
  const { hands, present, next, strings, onGo, onWrite } = props
  // The present shape and the next are slid into sight once either is out of
  // it. Where a passage goes back over more shapes than fit, that is the next
  // alone: the neck still has the present one.
  const strip = useRef<HTMLOListElement>(null)
  useEffect(() => {
    const box = strip.current
    const now = box?.querySelector<HTMLElement>('[aria-current]')
    if (!box || !now) return
    const after = box.querySelector<HTMLElement>('.next') ?? now
    const [first, last] =
      now.offsetLeft < after.offsetLeft ? [now, after] : [after, now]
    const start = first.offsetLeft
    const end = last.offsetLeft + last.offsetWidth
    const isInSight =
      start >= box.scrollLeft && end <= box.scrollLeft + box.clientWidth
    const fits = end - start <= box.clientWidth
    if (!isInSight) box.scrollLeft = fits ? start : after.offsetLeft
  }, [present, next])
  return (
    <ol className="shapes" ref={strip} aria-label="Shapes">
      {hands.map((hand) => {
        const { chord, at, isBeyondHand } = hand
        const places = chord?.places ?? hand.places
        const name = chord?.name
        const isNoShape = isBeyondHand && !chord
        const unwritten = chord?.isWritten === false ? chord.name : undefined
        return (
          <li
            key={[at.measure, at.voice, at.event].join()}
            aria-current={hand === present ? 'true' : undefined}
            className={hand === next ? 'next' : undefined}
          >
            <button
              className="play"
              aria-label={
                `Go to ${name || 'notes'}, frets ${shapeText(places, strings)}` +
                (isNoShape ? ', not one shape' : '')
              }
              onPointerDown={keepFocus}
              onClick={() => onGo(hand)}
            >
              <SmallShape
                places={places}
                strings={strings}
                isChord={chord !== undefined}
              />
              {isNoShape && <span>Not one shape</span>}
              {!(unwritten && onWrite) && (
                <span>{unwritten ? `(${unwritten})` : name}</span>
              )}
            </button>
            {unwritten && onWrite && (
              <button
                className="write"
                aria-label={`Write ${unwritten}`}
                title={`Write ${unwritten}`}
                onPointerDown={keepFocus}
                onClick={() => onWrite(hand, unwritten)}
              >
                + {unwritten}
              </button>
            )}
          </li>
        )
      })}
    </ol>
  )
}
