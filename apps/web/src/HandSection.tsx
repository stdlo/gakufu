import type { Instrument } from '@gakufu/core'
import type { ReactNode } from 'react'
import { Icon } from './icons.tsx'
import { keepFocus } from './keepFocus.ts'

// One hand of the window: its instrument and what it plays, the drawing, and a
// press away what the drawing doesn't say. What its marks mean is in Help.
export function HandSection(props: {
  instrument: Instrument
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
  // What a player of the instrument calls those.
  waysName: string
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
    <section
      className="hand"
      data-instrument={props.instrument}
      aria-label={title}
    >
      <header>
        <h2>{title}</h2>
        <strong className="played" aria-live="polite" title={name}>
          {name}
        </strong>
        <div className="tools">
          <button
            aria-label="Play this"
            title="Play this"
            disabled={!onHear}
            onPointerDown={keepFocus}
            onClick={onHear}
          >
            <Icon name="speaker" />
          </button>
          <button
            aria-expanded={ways !== undefined && showsWays}
            disabled={!ways}
            onPointerDown={keepFocus}
            onClick={props.onWays}
          >
            {props.waysName}
          </button>
        </div>
        {says}
      </header>
      {over && (otherWays || over)}
      <div className="drawing">{props.children}</div>
      {!over && otherWays}
    </section>
  )
}
