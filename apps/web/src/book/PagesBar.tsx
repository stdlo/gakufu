import type { PagesPiece } from '@gakufu/pages'
import type { Back } from '../BackLink.tsx'
import { Icon } from '../icons.tsx'
import { keepFocus } from '../keepFocus.ts'
import type { ReadIn } from '../ListSteps.tsx'
import { PieceBar, wordsOf } from '../PieceBar.tsx'
import { usePointer } from '../pointer.ts'
import { StepsByTouch, UndoRedo, type Steps } from '../UndoRedo.tsx'

// What of the bar gives up its word where there is no room for it.
const leastNeededWords = wordsOf(['.write'])

// The top bar of a score that is pages: the way back, its name, and with a mouse
// the way to write on it, which a finger has at the foot.
export function PagesBar(props: {
  piece: PagesPiece
  back: Back
  list: ReadIn | undefined
  isFull: boolean
  onFull: () => void
  steps: Steps
  // Whether what the pages are written on with is in sight, and the steps with it.
  hasTools: boolean
  // Writing with a finger or the mouse, as the pencil always does.
  isWriting: boolean
  onWrite: () => void
}) {
  const { title, composer } = props.piece
  const isByTouch = usePointer() === 'touch'
  return (
    <PieceBar
      back={props.back}
      title={title}
      by={composer}
      list={props.list}
      isFull={props.isFull}
      onFull={props.onFull}
      leastNeeded={leastNeededWords}
      isBare={isByTouch}
    >
      {isByTouch ? (
        (!props.isFull || props.hasTools) && <StepsByTouch {...props.steps} />
      ) : (
        <div className="pod own-tools">
          <UndoRedo {...props.steps} />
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
      )}
    </PieceBar>
  )
}
