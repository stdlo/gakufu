// Moving what is selected up or down by a drag, by as many steps as it goes
// along the staff.

import { pitchSteps } from './changes.ts'
import type { Editor } from './editor.ts'
import { getEditor, update } from './store.ts'

// Each step is taken from `start`, the editor as the drag found it, so the
// whole drag is one step for Undo. `last` is the editor as the drag left it:
// once something else has changed that, the drag is over.
export type NoteDrag = { start: Editor; last: Editor; steps: number }

// Takes hold of what is selected.
export function takeSelected(): NoteDrag {
  const start = getEditor()
  return { start, last: start, steps: 0 }
}

export function isDragOver(drag: NoteDrag): boolean {
  return getEditor() !== drag.last
}

export function dragTo(drag: NoteDrag, steps: number): void {
  drag.steps = steps
  update(() => (steps === 0 ? drag.start : pitchSteps(drag.start, steps)))
  drag.last = getEditor()
}

export function putBack(drag: NoteDrag): void {
  if (!isDragOver(drag)) update(() => drag.start)
}
