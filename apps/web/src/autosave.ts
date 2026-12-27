// Saves the open score shortly after each change, and says when a save
// did not go through.

import type { Score } from '@gakufu/core'
import { useSyncExternalStore } from 'react'
import { saveScore } from './db.ts'
import { getEditor, onChange } from './store.ts'

const SAVE_DELAY = 400

let unsaved = false
const listeners = new Set<() => void>()

function setUnsaved(value: boolean): void {
  if (value === unsaved) return
  unsaved = value
  for (const listener of listeners) listener()
}

// Says that something could not be stored, for whatever shows it.
export function saveFailed(): void {
  setUnsaved(true)
}

// Whether the last save failed, so the changes since are only in memory.
export function useUnsaved(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => unsaved,
  )
}

// Starts saving the open score as it changes, and at once when the page
// is hidden. A save that fails is tried again with the next change.
// Returns the function that stops it, after one last save.
export function autosave(): () => void {
  let saved: Score = getEditor().score
  let timer: number | undefined
  const save = () => {
    window.clearTimeout(timer)
    const { score } = getEditor()
    if (score === saved) return
    saveScore(score).then(
      () => {
        saved = score
        setUnsaved(false)
      },
      () => setUnsaved(true),
    )
  }
  const stop = onChange(() => {
    window.clearTimeout(timer)
    timer = window.setTimeout(save, SAVE_DELAY)
  })
  window.addEventListener('pagehide', save)
  return () => {
    stop()
    window.removeEventListener('pagehide', save)
    save()
    setUnsaved(false)
  }
}
