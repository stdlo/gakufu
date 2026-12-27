// The one editor the app has open, and the hook components read it with.

import { useSyncExternalStore } from 'react'
import type { Editor } from './editor.ts'

let current: Editor | undefined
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

// Changes the open editor with one of the functions in `editor.ts`.
export function update(change: (editor: Editor) => Editor): void {
  // What the last key press was told is gone before the next one acts.
  const editor = getEditor()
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
