// A score as the library stores it, and what each thing its owner does to
// it makes of the record. Nothing here touches the browser's storage.

import type { Score } from '@gakufu/core'

export type Stored = {
  id: string
  title: string
  // When its owner last changed it, on whichever device.
  updated: number
  score: Score
  // When it was deleted, for one that can still be put back.
  deleted?: number
  // How many times it has been written in this browser: edited, deleted,
  // put back, or replaced by what a place had. Whoever read it tells by
  // this whether it is still as they read it.
  writes?: number
  // The revision a place has that this was last in step with, for a score
  // that a place has kept.
  rev?: number
  // Whether it has changed since, so that the place is still to be told.
  changed?: boolean
  // The write to the place whose answer has not come: the revision it
  // makes, the hash of what was sent, and what `writes` was then.
  sending?: { rev: number; hash: string; writes: number }
}

export function writesOf(stored: Stored | undefined): number {
  return stored?.writes ?? 0
}

// A score as it is first stored.
export function storedNew(score: Score): Stored {
  return { id: score.id, title: score.title, updated: Date.now(), score }
}

// What a record that its owner writes again keeps: that it was written
// once more, and for one a place has kept, that it has changed since.
function writtenAgain(
  stored: Stored,
): Pick<Stored, 'writes' | 'rev' | 'changed' | 'sending'> {
  const { rev, sending } = stored
  return {
    writes: writesOf(stored) + 1,
    ...(rev !== undefined && { rev, changed: true }),
    ...(sending && { sending }),
  }
}

// A score stored over what is there, if anything is. One that was deleted
// is in the library again.
export function savedOver(stored: Stored | undefined, score: Score): Stored {
  return { ...storedNew(score), ...(stored && writtenAgain(stored)) }
}

export function deletedNow(stored: Stored): Stored {
  return { ...stored, ...writtenAgain(stored), deleted: Date.now() }
}

// A deleted score put back as it is stored.
export function putBack({ deleted: _, ...stored }: Stored): Stored {
  return { ...stored, ...writtenAgain(stored) }
}
