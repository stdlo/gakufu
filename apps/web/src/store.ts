// The one editor the app has open, and the hook components read it with.

import { useSyncExternalStore } from 'react'
import type { Score } from '@gakufu/core'
import { KEEP_FIRST, refuse, VIEW, VIEW_ONLY, type Editor } from './editor.ts'
import { withPassageKept } from './passage.ts'
import { inWords } from './pointer.ts'
import { isUnkept, setUnkept } from './unkept.ts'
import { overText } from './verseText.ts'
import { replaced } from './writingPlace.ts'

let current: Editor | undefined
// Why `update` changes nothing now, while a take is played into the score
// or another device's change takes its place.
let held: string | undefined
// The score another device's change put in the place of the open one.
let brought: Score | undefined
// What was last copied, which goes from one score to the next.
let copied: Pick<Editor, 'clipboard' | 'copiedFrom' | 'carried'> = {
  clipboard: [],
  copiedFrom: undefined,
  carried: undefined,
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
    const { clipboard, copiedFrom, carried } = editor
    copied = {
      clipboard,
      copiedFrom,
      // In another score its place is still to be chosen.
      carried: carried && { ...carried, isPlaced: false },
    }
  }
  if (!editor) {
    setUnkept(false)
    brought = undefined
  }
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
  setUnkept(true)
  openEditor({ ...editor, mode: VIEW })
}

// Puts the open score as another device left it in the place of the one
// that is open.
export function bringIn(score: Score): void {
  brought = score
  setEditor(replaced(getEditor(), score))
}

// Whether a score came from another device, and has not been changed since.
export function isBrought(score: Score): boolean {
  return score === brought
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

// Whether something keeps the open editor from changing.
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
    isUnkept() && wouldEdit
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
