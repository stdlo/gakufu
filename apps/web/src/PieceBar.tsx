import { useRef } from 'react'
import { BackLink, type Back } from './BackLink.tsx'
import { HelpOpener } from './Help.tsx'
import { Icon } from './icons.tsx'
import { keepFocus } from './keepFocus.ts'
import { OptionsOpener } from './Options.tsx'
import { usePointer } from './pointer.ts'
import { useScoreDress } from './settings.ts'
import { useWholeRow } from './wholeRow.ts'

// The bar over what is open, whatever kind it is: the way back, its name, the
// tools of its kind, and at the end the button for the full screen and Options.
// It keeps its room while the screen is full, so that nothing under it moves.
// The way back and the button that brings the rest again stay in sight there,
// each in its place, on the paper of the page. What belongs together is a `pod`,
// which a look may draw as one thing and is else no box of its own.
export function PieceBar(props: {
  back: Back
  title: string
  // Who made it, beside its title.
  by?: string | undefined
  isFull: boolean
  onFull: () => void
  // What has words on it, the least needed first, the same function each time.
  leastNeeded: (bar: HTMLElement) => Element[]
  // What Options does, where a key does it too.
  optionsHint?: string
  // What stands between Help and the button for the full screen.
  beforeEnd?: React.ReactNode
  // Whether it is two round buttons over the page, the way back and Options,
  // and the page has the screen.
  bare?: boolean
  children: React.ReactNode
}) {
  const { title, by, isFull } = props
  const bar = useRef<HTMLElement>(null)
  useWholeRow(bar, props.leastNeeded)
  const dress = useScoreDress()
  // A finger has Help in Options.
  const isByTouch = usePointer() === 'touch'
  const toggles = isFull ? 'Show the bars' : 'Full screen'
  return (
    <header
      className="bar top"
      data-bare={props.bare || undefined}
      ref={bar}
      {...(isFull && dress)}
    >
      <div className="pod where">
        <BackLink back={props.back} />
        <div className="score-name">
          <h1>{title}</h1>
          {by && <span>{by}</span>}
        </div>
      </div>
      {props.children}
      <div className="pod ends">
        {!isByTouch && <HelpOpener />}
        {props.beforeEnd}
        {!props.bare && (
          <button
            className="tool full-screen"
            aria-label={toggles}
            aria-description={`${toggles} (R)`}
            onPointerDown={keepFocus}
            onClick={props.onFull}
          >
            <Icon name={isFull ? 'shrink' : 'expand'} />
            <span>Full screen</span>
          </button>
        )}
        <OptionsOpener
          isNamed
          {...(props.optionsHint && { says: props.optionsHint })}
        />
      </div>
    </header>
  )
}

// What of a bar may give up its words, by the selector of each.
export function wordsOf(selectors: string[]): (bar: HTMLElement) => Element[] {
  return (bar) =>
    selectors
      .map((selector) => bar.querySelector(selector))
      .filter((element) => element !== null)
}
