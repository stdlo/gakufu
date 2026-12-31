// Where a mode begins: where the reader is looking, when what was selected
// has been scrolled off the screen.

import { isSelecting } from './selecting.ts'
import { byApp, here, type Editor } from './editor.ts'
import { pressedBy } from './pointer.ts'
import { select } from './selection.ts'

// The measure at the top of what is on the screen, or nothing while what the
// editor is at is on it itself.
type Looker = (editor: Editor) => number | undefined

let looker: Looker | undefined

// Says how the open score's page is looked at, or that no score is open.
export function setLooker(looks: Looker | undefined): void {
  looker = looks
}

function isEntered(from: Editor, to: Editor): boolean {
  const { name } = to.mode
  if (name === from.mode.name || name === 'view') return false
  return name !== 'normal' || from.mode.name === 'view'
}

// Whether Notes goes on after the note that was written last while editing,
// which it does wherever that is.
function isGoingOn({ mode, selection }: Editor, to: Editor): boolean {
  return (
    mode.name !== 'view' &&
    to.mode.name === 'notes' &&
    selection?.by === 'writing'
  )
}

// Makes a change of the editor. One that enters a mode moves nothing on the
// screen, so it goes to what is there first: a mode begins at a note that is
// seen. Leaving a mode goes nowhere, and neither does a run of notes or
// measures, which is changed as a whole wherever it is. What a finger changes
// is what it touched.
export function changeInSight(
  editor: Editor,
  change: (editor: Editor) => Editor,
): Editor {
  const changed = change(editor)
  const isElsewhere =
    pressedBy() === 'keys' &&
    changed.score === editor.score &&
    isEntered(editor, changed) &&
    !isGoingOn(editor, changed) &&
    !isSelecting(editor)
  const measure = isElsewhere ? looker?.(editor) : undefined
  const at = here(editor)
  return measure === undefined || !at
    ? changed
    : change(byApp(select(editor, { ...at, measure, voice: 0, event: 0 })))
}
