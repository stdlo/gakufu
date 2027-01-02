import type { PagesPiece } from '@gakufu/pages'
import type { Back } from '../BackLink.tsx'
import { Icon } from '../icons.tsx'
import { keepFocus } from '../keepFocus.ts'
import type { ReadIn } from '../ListSteps.tsx'
import { PieceBar, wordsOf } from '../PieceBar.tsx'

// What of the bar gives up its word where there is no room for it.
const leastNeededWords = wordsOf(['.write'])

// The top bar of a score that is pages: what of the bar of any score works
// without notes.
export function PagesBar(props: {
  piece: PagesPiece
  back: Back
  list: ReadIn | undefined
  isFull: boolean
  onFull: () => void
  // Writing with a finger or the mouse, as the pencil always does.
  isWriting: boolean
  onWrite: () => void
}) {
  const { title, composer } = props.piece
  return (
    <PieceBar
      back={props.back}
      title={title}
      by={composer}
      list={props.list}
      isFull={props.isFull}
      onFull={props.onFull}
      leastNeeded={leastNeededWords}
    >
      <div className="pod own-tools">
        <button
          className="tool write"
          aria-description="Write (W)"
          aria-pressed={props.isWriting}
          onPointerDown={keepFocus}
          onClick={props.onWrite}
        >
          <Icon name="pencil" />
          <span>Write</span>
        </button>
      </div>
    </PieceBar>
  )
}
