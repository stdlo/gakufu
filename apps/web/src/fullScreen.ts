// Whether what is open has the whole screen, with the bars over it and under it
// away. Scores, songs, and pages share it, and it stays from one piece of a
// list to the next. `App.tsx` ends it when anything else is opened.

import { useSyncExternalStore } from 'react'

let isFull = false
const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function isFullScreen(): boolean {
  return isFull
}

export function setFullScreen(full: boolean): void {
  if (full === isFull) return
  isFull = full
  for (const listener of listeners) listener()
}

export function useFullScreen(): boolean {
  return useSyncExternalStore(subscribe, isFullScreen)
}
