import { Icon } from '../icons.tsx'
import { keyName } from '../keyNames.ts'
import type { Back } from '../BackLink.tsx'
import { keepFocus } from '../keepFocus.ts'
import { PieceBar, wordsOf } from '../PieceBar.tsx'

// What of the bar gives up its word where there is no room for it.
const leastNeededWords = wordsOf(['.edit-text'])

// The top bar of a song: the way back, its name, and what changes it.
export function SongBar(props: {
  title: string
  artist: string | undefined
  back: Back
  canUndo: boolean
  canRedo: boolean
  // Whether its text can be opened, which that of a song from a link can't.
  hasText: boolean
  isTextOpen: boolean
  onUndo: () => void
  onRedo: () => void
  onText: () => void
  isFull: boolean
  onFull: () => void
}) {
  return (
    <PieceBar
      back={props.back}
      title={props.title}
      by={props.artist}
      isFull={props.isFull}
      onFull={props.onFull}
      leastNeeded={leastNeededWords}
    >
      <div className="pod own-tools">
        <button
          className="tool"
          aria-label="Undo"
          aria-description={`Undo (U or ${keyName('Ctrl+Z')})`}
          disabled={!props.canUndo}
          onPointerDown={keepFocus}
          onClick={props.onUndo}
        >
          <Icon name="undo" />
        </button>
        <button
          className="tool"
          aria-label="Redo"
          aria-description={`Redo (Shift+U or ${keyName('Ctrl+Shift+Z')})`}
          disabled={!props.canRedo}
          onPointerDown={keepFocus}
          onClick={props.onRedo}
        >
          <Icon name="redo" />
        </button>
        {props.hasText && (
          <button
            className="tool edit-text"
            aria-description="Edit the text (E)"
            aria-pressed={props.isTextOpen}
            onPointerDown={keepFocus}
            onClick={props.onText}
          >
            <Icon name="pencil" />
            <span>Edit</span>
          </button>
        )}
      </div>
    </PieceBar>
  )
}
