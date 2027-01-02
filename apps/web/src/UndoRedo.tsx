import { Icon } from './icons.tsx'
import { keepFocus } from './keepFocus.ts'
import { keyName } from './keyNames.ts'

export type Steps = {
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
}

// A step back and one on, for what has no commands of the score.
export function UndoRedo(props: Steps) {
  return (
    <>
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
    </>
  )
}

// The same for a finger, beside Options, once there is something to undo or redo.
export function StepsByTouch(props: Steps) {
  if (!props.canUndo && !props.canRedo) return null
  return (
    <div className="steps" role="toolbar" aria-label="Undo and redo">
      <UndoRedo {...props} />
    </div>
  )
}
