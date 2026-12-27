import type { ReactNode } from 'react'

type Props = {
  // What it is, as in "Play C, frets x 3 2 0 1 0".
  name: string
  onPlay: () => void
  onInsert: () => void
  children: ReactNode
}

// One way to play what is shown: press the drawing to hear it, or the
// button under it to put it in the score.
export function Playable({ name, onPlay, onInsert, children }: Props) {
  return (
    <li>
      <button className="play" aria-label={`Play ${name}`} onClick={onPlay}>
        {children}
      </button>
      <button aria-label={`Insert ${name}`} onClick={onInsert}>
        Insert
      </button>
    </li>
  )
}
