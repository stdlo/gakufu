// What syncing makes of a stored score: how it reads one, and what each of
// its writes leaves in the record. Nothing here touches the browser's
// storage. A write gives no record where the score is no longer as syncing
// saw it, so that what its owner did in between is never written over.

import { sampleScores, scoreToFile } from '@gakufu/core'
import type { KeptScore, Local, Sending } from '@gakufu/place'
import { writesOf, type Stored } from '../stored.ts'

let samples: string[] | undefined

// Whether a score is a sample as it was given, which is nobody's own.
function isSample(stored: Stored): boolean {
  samples ??= sampleScores().map(scoreToFile)
  return samples.includes(scoreToFile(stored.score))
}

export function localOf(stored: Stored): Local {
  const { id, score, updated, rev, sending } = stored
  const isDeleted = stored.deleted !== undefined
  return {
    id,
    score,
    isDeleted,
    updated,
    rev,
    // A score no place has kept is to be sent, unless it is deleted or a
    // sample.
    isChanged:
      stored.changed === true ||
      (rev === undefined && !isDeleted && !isSample(stored)),
    writes: writesOf(stored),
    sending,
  }
}

// Whether a record, or that there is none, is as syncing saw it.
function isAsSeen(
  stored: Stored | undefined,
  seen: Local | undefined,
): boolean {
  return (stored && writesOf(stored)) === seen?.writes
}

// The record once it holds what the place has as revision `rev`: a score,
// or none for one that was deleted.
export function taken(
  stored: Stored | undefined,
  id: string,
  kept: KeptScore | undefined,
  rev: number,
  seen: Local | undefined,
): Stored | undefined {
  if (!isAsSeen(stored, seen)) return undefined
  const writes = writesOf(stored) + 1
  if (kept) {
    const { score, updated } = kept
    return { id, title: score.title, updated, score, writes, rev }
  }
  if (!stored) return undefined
  const { sending: _, ...rest } = stored
  const deleted = stored.deleted ?? Date.now()
  return { ...rest, deleted, writes, rev, changed: false }
}

// The record once it stands on the place's revision `rev`: in step with it
// when `isSent` and it was not written since, or still to be sent.
export function stoodOn(
  stored: Stored | undefined,
  seen: Local,
  rev: number,
  isSent: boolean,
): Stored | undefined {
  if (!stored) return undefined
  const { sending: _, ...rest } = stored
  return { ...rest, rev, changed: !isSent || !isAsSeen(stored, seen) }
}

// The record once it holds the write that is about to be sent for it, or
// none.
export function sendingNoted(
  stored: Stored | undefined,
  seen: Local,
  sending: Sending | undefined,
): Stored | undefined {
  if (!stored || !isAsSeen(stored, seen)) return undefined
  const { sending: _, ...rest } = stored
  return sending ? { ...rest, sending } : rest
}

// The record of a score added under `id`, to be sent as a new one, where
// that id is free.
export function added(
  stored: Stored | undefined,
  id: string,
  { score, updated }: KeptScore,
): Stored | undefined {
  if (stored) return undefined
  return { id, title: score.title, updated, score: { ...score, id } }
}

// The record tied to no place's revisions any longer.
export function forgotten(stored: Stored): Stored {
  const { rev: _, changed: __, sending: ___, ...rest } = stored
  return rest
}
