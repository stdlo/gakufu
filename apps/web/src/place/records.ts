// What syncing makes of a stored score: how it reads one, and what each of
// its writes leaves in the score's record and in what is noted of it.
// Nothing here touches the browser's storage. A write that goes by how the
// score was seen gives nothing where the record is no longer so, so that
// what its owner did in between is never written over.

import { sampleScores, scoreToFile } from '@gakufu/core'
import type { KeptScore, Local, Sending } from '@gakufu/place'
import {
  deletedNow,
  isInStep,
  markOf,
  storedNew,
  type Entry,
  type Left,
  type Noted,
  type Stored,
} from '../stored.ts'

let samples: string[] | undefined

// Whether a score is a sample as it was given, which is nobody's own.
function isSample(stored: Stored): boolean {
  samples ??= sampleScores().map(scoreToFile)
  return samples.includes(scoreToFile(stored.score))
}

export function localOf(stored: Stored, noted: Noted | undefined): Local {
  const { id, score, updated } = stored
  const isDeleted = stored.deleted !== undefined
  return {
    id,
    score,
    isDeleted,
    updated,
    rev: noted?.rev,
    // A score no place has kept is to be sent, unless it is deleted or a
    // sample.
    isChanged:
      noted?.rev === undefined
        ? !isDeleted && !isSample(stored)
        : !isInStep({ stored, noted }),
    written: markOf(stored),
    sending: noted?.sending,
  }
}

// Whether a record, or that there is none, is as syncing saw it.
function isAsSeen(
  stored: Stored | undefined,
  seen: Local | undefined,
): boolean {
  return (stored && markOf(stored)) === seen?.written
}

// What is left once the library holds what the place has as revision
// `rev`: a score, or none for one that was deleted.
export function taken(
  { stored }: Entry,
  id: string,
  kept: KeptScore | undefined,
  rev: number,
  seen: Local | undefined,
): Left | undefined {
  if (!isAsSeen(stored, seen)) return undefined
  const theirs = kept
    ? { ...storedNew(kept.score), updated: kept.updated }
    : stored && (stored.deleted === undefined ? deletedNow(stored) : stored)
  return theirs && { stored: theirs, noted: { id, rev, holds: markOf(theirs) } }
}

// What is left once a score stands on the place's revision `rev`: in step
// with it when the record that was seen is what was sent, and still to be
// sent otherwise, as a record written since always is.
export function stoodOn(
  { stored }: Entry,
  seen: Local,
  rev: number,
  isSent: boolean,
): Left | undefined {
  if (!stored) return undefined
  return { noted: { id: seen.id, rev, ...(isSent && { holds: seen.written }) } }
}

// What is left once the write that is about to be sent for a score is
// noted, or that none is under way.
export function sendingNoted(
  { stored, noted }: Entry,
  seen: Local,
  sending: Sending | undefined,
): Left | undefined {
  if (!stored || !isAsSeen(stored, seen)) return undefined
  const { sending: _, ...rest } = noted ?? { id: seen.id }
  return { noted: sending ? { ...rest, sending } : rest }
}

// What is left once a score is added under `id`, to be sent as a new one,
// where that id is free.
export function added(
  { stored }: Entry,
  id: string,
  { score, updated }: KeptScore,
): Left | undefined {
  if (stored) return undefined
  return { stored: { ...storedNew({ ...score, id }), updated } }
}
