import { useRef, type ReactNode } from 'react'
import { keepFocus } from '../keepFocus.ts'

// Said where what is drawn over the ways to play something is the only one.
export const NO_OTHER_WAY = 'No other way to play it.'

type Props = {
  // What it is, as in "Play C, frets x 3 2 0 1 0".
  name: string
  // What the drawing says beyond the name, for someone who can't see it.
  // Empty when it says no more.
  details: string
  onPlay: () => void
  // Puts it in the score. With none, it is only heard.
  onInsert: (() => void) | undefined
  // Whether it is another way to play what is selected in the score, so that a
  // press on the drawing puts it there and there is no button for that.
  isInPlace: boolean
  // Whether it is how those notes are written now.
  isWritten?: boolean
  children: ReactNode
}

// One way to play what is shown. It is heard as it is pointed at, or gone to by
// the keyboard, and once more as it is pressed.
export function Playable(props: Props) {
  const { name, details, onPlay, onInsert, isInPlace, children } = props
  const drawing = details ? `${name}, ${details}` : name
  // Told by a move of the mouse, since one that comes to lie under a mouse at
  // rest is not pointed at.
  const isPointedAt = useRef(false)
  const putInPlace = isInPlace ? onInsert : undefined
  return (
    <li>
      <button
        className="play"
        aria-label={`${putInPlace ? 'Write' : 'Play'} ${drawing}`}
        aria-current={props.isWritten || undefined}
        aria-description={putInPlace && 'Puts it in the score'}
        onPointerMove={({ pointerType }) => {
          if (pointerType !== 'mouse' || isPointedAt.current) return
          isPointedAt.current = true
          onPlay()
        }}
        onPointerLeave={() => {
          isPointedAt.current = false
        }}
        onFocus={({ currentTarget }) => {
          if (currentTarget.matches(':focus-visible')) onPlay()
        }}
        onPointerDown={keepFocus}
        onClick={() => {
          onPlay()
          putInPlace?.()
        }}
      >
        {children}
      </button>
      {onInsert && !isInPlace && (
        <button aria-label={`Insert ${name}`} onClick={onInsert}>
          Insert
        </button>
      )}
    </li>
  )
}
