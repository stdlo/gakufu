// Where on the screen what is worked on is, for a window that floats over the
// score to keep clear of it: what is selected, or while the score plays the
// line at what sounds.

import type { Box } from './windowBox.ts'

type AtWork = {
  // From the browser window's top left corner, or nothing where there is none.
  box: Box | undefined
  // The height of the highest line of music, in pixels.
  line: number
}

const NOWHERE: AtWork = { box: undefined, line: 0 }
let look = () => NOWHERE
const listeners = new Set<() => void>()

// Has the score say where it is. Returns what ends that.
export function setAtWork(where: () => AtWork): () => void {
  look = where
  return () => {
    look = () => NOWHERE
  }
}

export function whereAtWork(): AtWork {
  return look()
}

// Hears each time that it may be somewhere else, which is each frame while the
// score plays.
export function onWorkMoved(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function workMoved(): void {
  for (const listener of listeners) listener()
}
