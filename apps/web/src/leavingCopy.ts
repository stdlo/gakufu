// A copy of a score that its page made as it went away, kept where the
// browser stores a thing at once. The library's own storage takes each
// write in its turn, and one that still waits for another's, as for a
// sync's, goes with the page. The copy is put in the library before
// anything else is read or written there.

import {
  fromOlderVersion,
  SCHEMA_VERSION,
  type VersionedScore,
} from '@gakufu/core'
import { listingOf, type Stored } from './stored.ts'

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

// Drops whatever copy there is of a score, for one deleted for good.
export function dropCopyOf(id: string): void {
  localStorage.removeItem(KEY + id)
}

// A copy that a page left behind. `settle` is told whether the library has
// it now: it is then dropped, and else left to be tried again.
export type CopyLeft = { stored: Stored; settle: (isStored: boolean) => void }

// The copies this page has seen to, by their text: those on their way into
// the library, so that each is put there once however often the library is
// asked for meanwhile, and those that can't be read.
const seenTo = new Set<string>()

// The score a copy is of, as this Gakufu holds it, or none for a copy that
// is damaged or that a newer Gakufu left.
function read(text: string): Stored | undefined {
  try {
    const left: Omit<Stored, 'score'> & { score: VersionedScore } =
      JSON.parse(text)
    const { id, score } = left
    if (typeof id !== 'string' || score.schemaVersion > SCHEMA_VERSION) {
      return undefined
    }
    const stored = { ...left, score: fromOlderVersion(score) }
    // What the library shows of it can be told only of a whole score.
    listingOf(stored)
    return stored
  } catch {
    return undefined
  }
}

// The copies that pages left behind and that are still to be seen to.
export function copiesLeft(): CopyLeft[] {
  let keys: string[]
  try {
    keys = Object.keys(localStorage).filter((key) => key.startsWith(KEY))
  } catch {
    // A browser that keeps nothing has none.
    return []
  }
  return keys.flatMap((key) => {
    const text = localStorage.getItem(key)
    if (text === null || seenTo.has(text)) return []
    seenTo.add(text)
    const stored = read(text)
    if (!stored) return []
    const drop = dropping(key, text)
    const settle = (isStored: boolean) => {
      if (isStored) drop()
      seenTo.delete(text)
    }
    return [{ stored, settle }]
  })
}
