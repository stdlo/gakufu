import type { GuitarHand } from '@gakufu/theory'
import { useEffect, useRef } from 'react'
import { keepFocus } from '../Tool.tsx'
import { SmallShape, shapeText } from './SmallShape.tsx'

type Props = {
  hands: GuitarHand[]
  // Which of them the hand holds now.
  present: number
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
  // The present shape is slid into sight with the next, once it is out of it.
  const strip = useRef<HTMLOListElement>(null)
  useEffect(() => {
    const box = strip.current
    const now = box?.children[present]
    if (!box || !(now instanceof HTMLElement)) return
    const after = now.nextElementSibling
    const last = after instanceof HTMLElement ? after : now
    const isInSight =
      now.offsetLeft >= box.scrollLeft &&
      last.offsetLeft + last.offsetWidth <= box.scrollLeft + box.clientWidth
    if (!isInSight) box.scrollLeft = now.offsetLeft
  }, [present, hands])
  return (
    <ol className="shapes" ref={strip} aria-label="Shapes">
      {hands.map((hand, index) => {
        const { chord, at, isBeyondHand } = hand
        const places = chord?.places ?? hand.places
        const name = chord?.name
        const isNoShape = isBeyondHand && !chord
        const isNext = next?.measure === hand.measure && next.tick === hand.tick
        const unwritten = chord?.isWritten === false ? chord.name : undefined
        return (
          <li
            key={[at.measure, at.voice, at.event].join()}
            aria-current={index === present ? 'true' : undefined}
            className={isNext ? 'next' : undefined}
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
