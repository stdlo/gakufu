import type { ReactNode } from 'react'

// Said where what is drawn over the ways to play something is the only one.
export const NO_OTHER_WAY = 'No other way to play it.'

type Props = {
  // What it is, as in "Play C, frets x 3 2 0 1 0".
  name: string
  // What the drawing says beyond the name, for someone who can't see it.
  // Empty when it says no more.
  details: string
  onPlay: () => void
  // With none, there is no button to put it in the score.
  onInsert: (() => void) | undefined
  children: ReactNode
}

// One way to play what is shown: press the drawing to hear it, or the
// button under it, when there is one, to put it in the score.
export function Playable({ name, details, onPlay, onInsert, children }: Props) {
  const drawing = details ? `${name}, ${details}` : name
  return (
    <li>
      <button className="play" aria-label={`Play ${drawing}`} onClick={onPlay}>
        {children}
      </button>
      {onInsert && (
        <button aria-label={`Insert ${name}`} onClick={onInsert}>
          Insert
        </button>
      )}
    </li>
  )
}
