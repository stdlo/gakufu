import type { PagesPiece } from '@gakufu/pages'
import { useRef } from 'react'
import { HelpOpener } from '../Help.tsx'
import { Icon } from '../icons.tsx'
import { Opener } from '../Popover.tsx'
import { keepFocus } from '../Tool.tsx'
import { useWholeRow } from '../wholeRow.ts'

// What the bar has words on, the least needed first.
const WORDED = [
  '.help-opener',
  '.app-options',
  '.this-score',
  '.read > .tool',
  '.write',
]

function leastNeededWords(bar: HTMLElement): Element[] {
  return WORDED.map((selector) => bar.querySelector(selector)).filter(
    (element) => element !== null,
  )
}

// The top bar of a score that is pages: what of the bar of any score works
// without notes.
export function PagesBar(props: {
  piece: PagesPiece
  // Where the way back goes for a score read in a list: to the list, by its
  // name.
  back: { to: string; name: string } | undefined
  onRead: () => void
  // Writing with a finger or the mouse, as the pencil always does.
  onWrite: () => void
}) {
  const { back } = props
  const { title, composer } = props.piece
  const bar = useRef<HTMLElement>(null)
  useWholeRow(bar, leastNeededWords)
  return (
    <header className="bar top" ref={bar}>
      <a
        className="tool"
        href={back?.to ?? '#/'}
        aria-label={back ? 'Back to the list' : 'Back to the library'}
        title={back?.name ?? 'Library'}
      >
        <Icon name="back" />
      </a>
      <div className="score-name">
        <h1 title={title}>{title}</h1>
        {composer && <span>{composer}</span>}
      </div>
      <div className="read">
        <button
          className="tool"
          title="Read (R)"
          onPointerDown={keepFocus}
          onClick={props.onRead}
        >
          <Icon name="stand" />
          <span>Read</span>
        </button>
      </div>
      <button
        className="tool write"
        title="Write (W)"
        onPointerDown={keepFocus}
        onClick={props.onWrite}
      >
        <Icon name="pencil" />
        <span>Write</span>
      </button>
      <Opener
        popover="this-score"
        className="tool this-score"
        title="This score"
        onPointerDown={keepFocus}
      >
        <Icon name="sheet" />
        <span>This score</span>
      </Opener>
      <Opener
        popover="options"
        className="tool app-options"
        title="Options"
        onPointerDown={keepFocus}
      >
        <Icon name="sliders" />
        <span>Options</span>
      </Opener>
      <HelpOpener />
    </header>
  )
}
