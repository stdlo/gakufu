import type { Back } from '../BackLink.tsx'
import { Icon } from '../icons.tsx'
import { keepFocus } from '../keepFocus.ts'
import type { ReadIn } from '../ListSteps.tsx'
import { PieceBar, wordsOf } from '../PieceBar.tsx'
import { usePointer } from '../pointer.ts'
import { StepsByTouch, UndoRedo, type Steps } from '../UndoRedo.tsx'

// What of the bar gives up its word where there is no room for it.
const leastNeededWords = wordsOf(['.edit-text'])

// The top bar of a song: the way back, its name, and with a mouse what changes
// it, which a finger has at the foot.
export function SongBar(props: {
  title: string
  artist: string | undefined
  back: Back
  list: ReadIn | undefined
  steps: Steps
  // Whether its text can be opened, which that of a song from a link can't.
  hasText: boolean
  isTextOpen: boolean
  onText: () => void
  isFull: boolean
  onFull: () => void
}) {
  const isByTouch = usePointer() === 'touch'
  return (
    <PieceBar
      back={props.back}
      title={props.title}
      by={props.artist}
      list={props.list}
      isFull={props.isFull}
      onFull={props.onFull}
      leastNeeded={leastNeededWords}
      isBare={isByTouch}
    >
      {isByTouch ? (
        !props.isFull && <StepsByTouch {...props.steps} />
      ) : (
        <div className="pod own-tools">
          <UndoRedo {...props.steps} />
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
      )}
    </PieceBar>
  )
}
