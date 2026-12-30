// The one editor the app has open, and the hook components read it with.

import { useSyncExternalStore } from 'react'
import { KEEP_FIRST, refuse, VIEW, VIEW_ONLY, type Editor } from './editor.ts'
import { withPassageKept } from './passage.ts'
import { inWords } from './pointer.ts'
import { overText } from './verseText.ts'

let current: Editor | undefined
// Why `update` changes nothing now, while a take is played into the score.
let held: string | undefined
// Whether the open score is from a link and not in the library, so that no
// change of it is saved.
let unkept = false
// What was last copied, which goes from one score to the next.
let copied: Pick<Editor, 'clipboard' | 'copiedFrom'> = {
  clipboard: [],
  copiedFrom: undefined,
}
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
  if (editor) {
    copied = { clipboard: editor.clipboard, copiedFrom: editor.copiedFrom }
  }
  if (!editor) unkept = false
  for (const listener of listeners) listener()
}

// Opens a score, into which what was copied in the one before can be pasted.
export function openEditor(editor: Editor): void {
  setEditor({ ...editor, ...copied })
}

// Opens a score that is not in the library, for viewing only. What can be
// changed while viewing, such as the rows shown under a staff, can be here
// too: it is kept if the score is, and gone with it if not.
export function setUnkeptEditor(editor: Editor): void {
  unkept = true
  openEditor({ ...editor, mode: VIEW })
}

export function isUnkept(): boolean {
  return unkept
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

// Whether a take keeps the open editor from changing.
export function isHeld(): boolean {
  return held !== undefined
}

// Changes the open editor with one of the functions in `editor.ts`. Whatever
// makes the change, the words of an open text are kept before it when it
// would lose them.
export function update(change: (editor: Editor) => Editor): void {
  const editor = getEditor()
  if (held !== undefined) {
    setEditor(refuse(editor, held))
    return
  }
  // What the last key press was told is gone before the next one acts.
  const next = overText(
    editor.notice ? { ...editor, notice: undefined, offer: undefined } : editor,
    change,
  )
  const wouldEdit =
    next.mode.name !== 'view' || next.notice === inWords(VIEW_ONLY)
  setEditor(
    unkept && wouldEdit
      ? refuse(editor, KEEP_FIRST)
      : withPassageKept(editor, next),
  )
}

export function onChange(listener: () => void): () => void {
  return subscribe(listener)
}

// Reads one thing from the open editor, and renders again only when that
// thing is a different value.
export function useEditor<T>(read: (editor: Editor) => T): T {
  return useSyncExternalStore(subscribe, () => read(getEditor()))
}
