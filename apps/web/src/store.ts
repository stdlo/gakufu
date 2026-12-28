// The one editor the app has open, and the hook components read it with.

import { useSyncExternalStore } from 'react'
import { refuse, type Editor } from './editor.ts'

let current: Editor | undefined
// Why `update` changes nothing now, while a take is played into the score.
let held: string | undefined
const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getEditor(): Editor {
  if (!current) throw new Error('No score is open')
  return current
}

export function setEditor(editor: Editor | undefined): void {
  if (editor === current) return
  current = editor
  for (const listener of listeners) listener()
}

// Keeps the open editor from changing by `update`, which says this instead,
// or with none given lets it change again. What a refused edit was told
// goes with the reason it was told.
export function holdEditor(notice: string | undefined): void {
  if (held !== undefined && current?.notice === held) {
    setEditor({ ...current, notice })
  }
  held = notice
}

// Changes the open editor with one of the functions in `editor.ts`.
export function update(change: (editor: Editor) => Editor): void {
  const editor = getEditor()
  if (held !== undefined) {
    setEditor(refuse(editor, held))
    return
  }
  // What the last key press was told is gone before the next one acts.
  setEditor(change(editor.notice ? { ...editor, notice: undefined } : editor))
}

export function onChange(listener: () => void): () => void {
  return subscribe(listener)
}

// Reads one thing from the open editor, and renders again only when that
// thing is a different value.
export function useEditor<T>(read: (editor: Editor) => T): T {
  return useSyncExternalStore(subscribe, () => read(getEditor()))
}
