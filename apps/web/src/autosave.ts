// Saves the open score, or the open song, shortly after each change, and says
// when a save did not go through.

import { useSyncExternalStore } from 'react'
import { saveLeaving, saveRecord } from './db.ts'
import { hasPlace } from './place.ts'
import type { StoredContent } from './stored.ts'

const SAVE_DELAY = 400

// What is open and saved as it changes.
export type Saved<Work> = {
  // It as it is shown now, which is another only once it has changed.
  now: () => Work
  onChange: (listener: () => void) => () => void
  // What the library stores of it.
  toRecord: (work: Work) => StoredContent
  // Hands it over as a file.
  saveCopy: (work: Work) => void
}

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
export function isUnsaved(): boolean {
  return unsaved
}

// What the key that saves says, as there is nothing left for it to do, and
// what it says of a score or a song from a link, which is kept nowhere.
export const SAVED = 'Saved. Every change is kept as you make it.'
export const KEEP_TO_SAVE = 'Not kept. Keep it to save it.'

export function useUnsaved(): boolean {
  return useSyncExternalStore((listener) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }, isUnsaved)
}

// Starts saving what is open as it changes, and at once when the page is
// hidden or goes away: a reload, a closed tab, or another app in front on a
// phone, after which the page may never run again. It is saved as it is
// shown, with the words of an open text on it, so that a page that goes away
// before they are kept loses none. A save that fails is tried again with the
// next change. Returns the function that stops it, after one last save, and
// resolves once that save has settled. When the browser refuses that too,
// the score is handed over as a file.
export function autosave<Work>(open: Saved<Work>): () => Promise<void> {
  // The score last handed to the library, how storing it goes, and whether
  // it is kept even if the page goes now. A page that goes away says so more
  // than once, and hands it over once.
  let last = {
    work: open.now(),
    stored: Promise.resolve(),
    isSafe: true,
  }
  let timer: number | undefined
  // Once the score is left, how its last save went says nothing of the next.
  let isLeft = false
  const store = async (isLeaving = false) => {
    window.clearTimeout(timer)
    const work = open.now()
    // Undoing back to what was handed over last leaves nothing more to hand
    // over, unless it is still on its way as the page goes.
    if (work !== last.work || (isLeaving && !last.isSafe)) {
      const before = last
      const save = isLeaving ? saveLeaving : saveRecord
      const handed = {
        work,
        stored: save(open.toRecord(work)).then(
          () => {
            handed.isSafe = true
          },
          (error: unknown) => {
            if (last === handed) last = before
            throw error
          },
        ),
        isSafe: isLeaving,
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
  const stop = open.onChange(() => {
    window.clearTimeout(timer)
    timer = window.setTimeout(save, SAVE_DELAY)
  })
  // With a place chosen the library's storage may be at work for a sync, and
  // the last save may wait for that longer than the page is there.
  const storeLast = () => store(hasPlace())
  const saveGoing = () => void storeLast().catch(() => undefined)
  const saveHidden = () => {
    if (document.visibilityState === 'hidden') saveGoing()
  }
  // Closing the page would lose what is not stored, so the browser asks.
  const ask = (event: BeforeUnloadEvent) => {
    if (unsaved) event.preventDefault()
  }
  window.addEventListener('pagehide', saveGoing)
  document.addEventListener('visibilitychange', saveHidden)
  window.addEventListener('beforeunload', ask)
  return () => {
    stop()
    window.removeEventListener('pagehide', saveGoing)
    document.removeEventListener('visibilitychange', saveHidden)
    window.removeEventListener('beforeunload', ask)
    isLeft = true
    const work = open.now()
    // A phone saves a file only within the press that asked for it, so one
    // known to be needed is not left until the last save has failed.
    let settled: Promise<void>
    if (unsaved && work !== last.work) {
      open.saveCopy(work)
      settled = storeLast().catch(() => undefined)
    } else {
      settled = storeLast().catch(() => open.saveCopy(work))
    }
    saveOpenScore = undefined
    setUnsaved(false)
    return settled
  }
}
