// Saves the open score shortly after each change, and says when a save
// did not go through.

import { useSyncExternalStore } from 'react'
import { saveScore } from './db.ts'
import { saveCopy } from './download.ts'
import { getEditor, onChange } from './store.ts'
import { shownScore } from './verseText.ts'

const SAVE_DELAY = 400

let unsaved = false
const listeners = new Set<() => void>()
// Saves the open score now, while one is open.
let saveOpenScore: (() => Promise<void>) | undefined

// Stores what has changed in the open score, before something that would
// lose it, such as a reload. It rejects when the browser refuses.
export function saveNow(): Promise<void> {
  return saveOpenScore?.() ?? Promise.resolve()
}

function setUnsaved(value: boolean): void {
  if (value === unsaved) return
  unsaved = value
  for (const listener of listeners) listener()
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

// Starts saving the open score as it changes, and at once when the page is
// hidden or goes away: a reload, a closed tab, or another app in front on a
// phone, after which the page may never run again. It is saved as it is
// shown, with the words of an open text on it, so that a page that goes away
// before they are kept loses none. A save that fails is tried again with the
// next change. Returns the function that stops it, after one last save, and
// resolves once that save has settled. When the browser refuses that too,
// the score is handed over as a file.
export function autosave(): () => Promise<void> {
  // The score last handed to the library, and how storing it goes. A page
  // that goes away says so more than once, and hands it over once.
  let last = { score: getEditor().score, stored: Promise.resolve() }
  let timer: number | undefined
  // Once the score is left, how its last save went says nothing of the next.
  let isLeft = false
  const store = async () => {
    window.clearTimeout(timer)
    const score = shownScore(getEditor())
    // Undoing back to what was handed over last leaves nothing more to hand
    // over.
    if (score !== last.score) {
      const before = last
      const handed = {
        score,
        stored: saveScore(score).catch((error: unknown) => {
          if (last === handed) last = before
          throw error
        }),
      }
      last = handed
    }
    try {
      await last.stored
      if (!isLeft) setUnsaved(false)
    } catch (error) {
      if (!isLeft) setUnsaved(true)
      throw error
    }
  }
  // A save nobody waits for shows its failure through `useUnsaved`.
  const save = () => void store().catch(() => undefined)
  saveOpenScore = store
  const stop = onChange(() => {
    window.clearTimeout(timer)
    timer = window.setTimeout(save, SAVE_DELAY)
  })
  const saveHidden = () => {
    if (document.visibilityState === 'hidden') save()
  }
  // Closing the page would lose what is not stored, so the browser asks.
  const ask = (event: BeforeUnloadEvent) => {
    if (unsaved) event.preventDefault()
  }
  window.addEventListener('pagehide', save)
  document.addEventListener('visibilitychange', saveHidden)
  window.addEventListener('beforeunload', ask)
  return () => {
    stop()
    window.removeEventListener('pagehide', save)
    document.removeEventListener('visibilitychange', saveHidden)
    window.removeEventListener('beforeunload', ask)
    isLeft = true
    const score = shownScore(getEditor())
    // A phone saves a file only within the press that asked for it, so one
    // known to be needed is not left until the last save has failed.
    let settled: Promise<void>
    if (unsaved && score !== last.score) {
      saveCopy(score)
      settled = store().catch(() => undefined)
    } else {
      settled = store().catch(() => saveCopy(score))
    }
    saveOpenScore = undefined
    setUnsaved(false)
    return settled
  }
}
