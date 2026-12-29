// A copy of a score that its page made as it went away, kept where the
// browser stores a thing at once. The library's own storage takes each
// write in its turn, and one that still waits for another's, as for a
// sync's, goes with the page. The copy is put in the library before
// anything else is read or written there.

import type { Stored } from './stored.ts'

// Each copy is under this and its score's id.
const KEY = 'gakufu.leaving.'

// Drops a copy, unless a later one of the same score is in its place.
function dropping(key: string, text: string): () => void {
  return () => {
    if (localStorage.getItem(key) === text) localStorage.removeItem(key)
  }
}

// Keeps a copy of a score, and returns what drops it again.
export function keepCopy(stored: Stored): () => void {
  const key = KEY + stored.id
  const text = JSON.stringify(stored)
  try {
    localStorage.setItem(key, text)
    return dropping(key, text)
  } catch {
    // With no room for it, the library's own write is all there is.
    return () => undefined
  }
}

// The copies that pages left behind, each with what drops it.
export function copiesLeft(): { stored: Stored; drop: () => void }[] {
  try {
    return Object.keys(localStorage)
      .filter((key) => key.startsWith(KEY))
      .map((key) => {
        const text = localStorage.getItem(key) ?? ''
        return { stored: JSON.parse(text), drop: dropping(key, text) }
      })
  } catch {
    // A browser that keeps nothing has none.
    return []
  }
}
