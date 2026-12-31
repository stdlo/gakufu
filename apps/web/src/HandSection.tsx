import type { ReactNode } from 'react'
import { keepFocus } from './Tool.tsx'

// One hand of the window: its instrument and what it plays, the drawing, and a
// press away what the drawing doesn't say. What its marks mean is in Help.
export function HandSection(props: {
  title: string
  // What is played: the name of the chord or of the note.
  name?: string | undefined
  // What else is to be said of it.
  says?: ReactNode
  // What stands over the drawing, until the other ways take its place.
  over?: ReactNode
  // The other ways to play it, made when they are asked for, or nothing
  // where there can be none.
  ways: (() => ReactNode) | undefined
  showsWays: boolean
  onWays: () => void
  // Lets what is drawn be heard, where it can be at once.
  onHear: (() => void) | undefined
  children: ReactNode
}) {
  const { title, name, says, over, ways, showsWays, onHear } = props
  const otherWays = ways && showsWays && (
    <div className="other-ways">{ways()}</div>
  )
  return (
    <section className="hand" aria-label={title}>
      <header>
        <h2>{title}</h2>
        <strong className="played" aria-live="polite" title={name}>
          {name}
        </strong>
        <div className="tools">
          <button disabled={!onHear} onPointerDown={keepFocus} onClick={onHear}>
            Hear
          </button>
          {ways && (
            <button
              aria-expanded={showsWays}
              title="Other ways to play it"
              onPointerDown={keepFocus}
              onClick={props.onWays}
            >
              Other ways
            </button>
          )}
        </div>
        {says}
      </header>
      {over && (otherWays || over)}
      <div className="drawing">{props.children}</div>
      {!over && otherWays}
    </section>
  )
}
