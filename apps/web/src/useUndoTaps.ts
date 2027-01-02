// Two fingers tapped on the music undo and three redo, and say in a word what
// was taken back or done again. While the score is viewed no tap on it changes it,
// so they ask, with the button that does it.

import { NOTHING_TO, refuse, say } from './editor.ts'
import { useFingerTaps } from './fingerTaps.ts'
import { commandById } from './lookup.ts'
import { getEditor, update } from './store.ts'
import type { Run } from './Tool.tsx'

const SAID = {
  undo: {
    named: 'Undid',
    asks: 'Undo',
    plain: 'Undone.',
    none: NOTHING_TO.undo,
  },
  redo: {
    named: 'Redid',
    asks: 'Redo',
    plain: 'Redone.',
    none: NOTHING_TO.redo,
  },
}

// Steps back or on as the command does, and says what the step was of. Where
// there is none that is said, and what else keeps it from being made the command
// says in its own words.
export function step(run: Run, id: 'undo' | 'redo'): void {
  const before = getEditor()
  const last = (id === 'undo' ? before.past : before.future).at(-1)
  const { named, asks, plain, none } = SAID[id]
  if (!last) {
    update((editor) => say(editor, none))
    return
  }
  if (before.mode.name === 'view') {
    const ask = last.did ? `${asks}: ${last.did}?` : `${asks}?`
    update((editor) => refuse(editor, ask, id))
    return
  }
  run(commandById(id))
  if (getEditor().past.length === before.past.length) return
  update((editor) => say(editor, last.did ? `${named}: ${last.did}` : plain))
}

export function useUndoTaps(run: Run): void {
  useFingerTaps('.sheet', {
    onUndo: () => step(run, 'undo'),
    onRedo: () => step(run, 'redo'),
  })
}
