import { useRef } from 'react'
import { HelpOpener } from '../Help.tsx'
import { Icon } from '../icons.tsx'
import { keyName } from '../keyNames.ts'
import { Opener } from '../Popover.tsx'
import { keepFocus } from '../Tool.tsx'
import { useWholeRow } from '../wholeRow.ts'
import { THIS_SONG } from './ThisSong.tsx'

// What the bar has words on, the least needed first.
const WORDED = ['.help-opener', '.this-song', '.edit-text', '.read > .tool']

function leastNeededWords(bar: HTMLElement): Element[] {
  return WORDED.map((selector) => bar.querySelector(selector)).filter(
    (element) => element !== null,
  )
}

// The top bar of a song: the way back, its name, and what changes it.
export function SongBar(props: {
  title: string
  artist: string | undefined
  // Where the way back goes for a song read in a list: to the list, by its
  // name.
  back: { to: string; name: string } | undefined
  canUndo: boolean
  canRedo: boolean
  // Whether its text can be opened, which that of a song from a link can't.
  hasText: boolean
  isTextOpen: boolean
  onUndo: () => void
  onRedo: () => void
  onText: () => void
  onRead: () => void
}) {
  const { title, artist, back } = props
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
        {artist && <span>{artist}</span>}
      </div>
      <button
        className="tool"
        aria-label="Undo"
        title={`Undo (U or ${keyName('Ctrl+Z')})`}
        disabled={!props.canUndo}
        onPointerDown={keepFocus}
        onClick={props.onUndo}
      >
        <Icon name="undo" />
      </button>
      <button
        className="tool"
        aria-label="Redo"
        title={`Redo (Shift+U or ${keyName('Ctrl+Shift+Z')})`}
        disabled={!props.canRedo}
        onPointerDown={keepFocus}
        onClick={props.onRedo}
      >
        <Icon name="redo" />
      </button>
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
      {props.hasText && (
        <button
          className="tool edit-text"
          title="Edit the text (E)"
          aria-pressed={props.isTextOpen}
          onPointerDown={keepFocus}
          onClick={props.onText}
        >
          <Icon name="pencil" />
          <span>Edit</span>
        </button>
      )}
      <Opener
        popover={THIS_SONG}
        className="tool this-song"
        title="This song"
        onPointerDown={keepFocus}
      >
        <Icon name="sheet" />
        <span>This song</span>
      </Opener>
      <HelpOpener />
    </header>
  )
}
