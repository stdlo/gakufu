// Two fingers tapped on the music undo and three redo, and say in a word what
// was taken back or done again.

import { say } from './editor.ts'
import { useFingerTaps } from './fingerTaps.ts'
import { commandById } from './lookup.ts'
import { getEditor, update } from './store.ts'
import type { Run } from './Tool.tsx'

const SAID = {
  undo: { named: 'Undid', plain: 'Undone.' },
  redo: { named: 'Redid', plain: 'Redone.' },
}

// Steps back or on as the command does, which refuses in its own words, and
// says what the step was of where it was made.
function step(run: Run, id: 'undo' | 'redo'): void {
  const before = getEditor()
  const { did } = (id === 'undo' ? before.past : before.future).at(-1) ?? {}
  run(commandById(id))
  const { named, plain } = SAID[id]
  update((editor) =>
    editor.past.length === before.past.length
      ? editor
      : say(editor, did ? `${named}: ${did}` : plain),
  )
}

export function useUndoTaps(run: Run): void {
  useFingerTaps('.sheet', {
    onUndo: () => step(run, 'undo'),
    onRedo: () => step(run, 'redo'),
  })
}
