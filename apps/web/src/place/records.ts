// What syncing makes of a stored score: how it reads one, and what each of
// its writes leaves in the score's record and in what is noted of it.
// Nothing here touches the browser's storage. A write that goes by how the
// score was seen gives nothing where the record is no longer so, so that
// what its owner did in between is never written over.

import { sampleScores, scoreToFile, type Score } from '@gakufu/core'
import {
  isAlike,
  isSameContent,
  NewerContent,
  type AnyContent,
  type Content,
  type KeptContent,
  type Local,
  type Sending,
  type TakenAs,
} from '@gakufu/place'
import {
  deletedNow,
  isInStep,
  isToBeTold,
  markHere,
  markOf,
  putBack,
  storedContent,
  storedPiece,
  type Entry,
  type Gone,
  type Kept,
  type Left,
  type Listed,
  type Noted,
} from '../stored.ts'
import { ofKind, pieceContent, piecesTogether } from './ofPages.ts'

let samples: Map<string, string> | undefined

// The samples as their files, each under its id.
function sampleFiles(): Map<string, string> {
  samples ??= new Map(sampleScores().map((one) => [one.id, scoreToFile(one)]))
  return samples
}

// Whether a score is still to be read to tell whether it is a sample as it
// was given, which is nobody's own and is not sent. A sample keeps its id.
export function mayBeSample(listed: Listed, noted: Noted | undefined): boolean {
  return noted?.rev === undefined && sampleFiles().has(listed.id)
}

export function isSample(score: Score): boolean {
  return sampleFiles().get(score.id) === scoreToFile(score)
}

// A score as syncing sees it. `isGiven` says that it is a sample as it was
// given.
export function localOf(
  listed: Listed,
  noted: Noted | undefined,
  isGiven: boolean,
): Local {
  const isDeleted = listed.deleted !== undefined
  return {
    id: listed.id,
    isDeleted,
    updated: listed.updated,
    rev: noted?.rev,
    // A score no place has kept is to be sent, unless it is deleted or a
    // sample. Of one that was sent with no answer, the place may have it.
    isChanged:
      noted?.rev === undefined
        ? noted?.sending !== undefined || (!isDeleted && !isGiven)
        : !isInStep({ stored: listed, noted }),
    written: markOf(listed),
    sending: noted?.sending,
  }
}

// A score that is here no longer, as syncing sees it: deleted, with no time
// left that it was changed.
export function localGone(noted: Gone): Local {
  return {
    id: noted.id,
    isDeleted: true,
    updated: 0,
    rev: noted.rev,
    isChanged: isToBeTold({ stored: undefined, noted }),
    written: noted.gone.written,
    sending: noted.sending,
    ...(noted.gone.isForGood && { isForGood: true }),
  }
}

// What is in a record, where the record is as syncing saw it.
export function readAsSeen(
  stored: Kept | undefined,
  seen: Local,
): AnyContent | undefined {
  if (!stored || markOf(stored) !== seen.written) return undefined
  return 'piece' in stored ? { pages: pieceContent(stored) } : stored
}

// What the place has of a score, as the library stores it.
function storedFrom(kept: KeptContent, id: string): Kept {
  const { updated } = kept
  if (!('pages' in kept)) return { ...storedContent(kept, id), updated }
  const content = ofKind(kept, 'piece')
  if (!content) throw new NewerContent('No such kind of pages')
  return {
    ...storedPiece({ ...content.piece, id }, content.pages),
    updated,
  }
}

// Whether what is here of a score, or that there is nothing, is as syncing
// saw it.
function isAsSeen(entry: Entry, seen: Local | undefined): boolean {
  return markHere(entry) === seen?.written
}

// What is left once the library holds what the place has as revision
// `rev`: a score, or none for one that was deleted.
export function taken(
  entry: Entry,
  id: string,
  kept: KeptContent | undefined,
  rev: number,
  seen: Local | undefined,
  as: TakenAs,
): Left | undefined {
  if (!isAsSeen(entry, seen)) return undefined
  const { stored, noted } = entry
  if (stored && 'kind' in stored) return undefined
  const theirs = kept
    ? storedFrom(kept, id)
    : stored && (stored.deleted === undefined ? deletedNow(stored) : stored)
  if (theirs) {
    return {
      stored: theirs,
      noted: {
        id,
        rev,
        ...(as !== 'toBeSent' && { holds: markOf(theirs) }),
        ...(as === 'forGood' && { isToBeCleared: true }),
      },
    }
  }
  // Deleted at the place, and here no longer.
  const gone = noted?.gone
  return gone && { noted: { id, rev, holds: gone.written, gone } }
}

// What is left once two devices' changes to a score that is pages are one: it
// stands on the place's revision `rev`, and is to be sent unless it is as the
// place has it.
export function joined(
  entry: Entry,
  seen: Local,
  theirs: KeptContent,
  base: AnyContent | undefined,
  rev: number,
): Left | undefined {
  const { stored } = entry
  const content = ofKind(theirs, 'piece')
  if (!isAsSeen(entry, seen) || !content) return undefined
  if (!stored || !('piece' in stored)) return undefined
  const { id, updated } = stored
  const both = piecesTogether({
    ours: pieceContent(stored),
    theirs: content,
    base: ofKind(base, 'piece'),
    isOursLater: updated > theirs.updated,
  })
  const made = {
    ...storedPiece({ ...both.piece, id }, both.pages),
    updated: Math.max(updated, theirs.updated),
  }
  const isTheirs = isAlike(both, content)
  return {
    stored: made,
    noted: { id, rev, ...(isTheirs && { holds: markOf(made) }) },
  }
}

// What is left once a score stands on the place's revision `rev`: in step
// with it when the record that was seen is what was sent, and still to be
// sent otherwise, as a record written since always is.
export function stoodOn(
  { stored, noted }: Entry,
  seen: Local,
  rev: number,
  isSent: boolean,
): Left | undefined {
  const gone = stored ? undefined : noted?.gone
  if (!stored && !gone) return undefined
  return {
    noted: {
      id: seen.id,
      rev,
      ...(isSent && { holds: seen.written }),
      ...(gone && { gone, ...(noted?.drops && { drops: noted.drops }) }),
    },
  }
}

// What is left once the write that is about to be sent for a score is
// noted, or that none is under way.
export function sendingNoted(
  entry: Entry,
  seen: Local,
  sending: Sending | undefined,
): Left | undefined {
  if (!isAsSeen(entry, seen)) return undefined
  const { sending: _, ...rest } = entry.noted ?? { id: seen.id }
  return { noted: sending ? { ...rest, sending } : rest }
}

// What is left once it is noted that the place has a newer revision, `rev`,
// that waits for the score.
export function waitingNoted({ noted }: Entry, rev: number): Left | undefined {
  if (!noted || noted.waiting === rev) return undefined
  return { noted: { ...noted, waiting: rev } }
}

// What is left once a score is added under `id`, to be sent as a new one. Where
// it is there already nothing is, but that it comes back out of the trash. Where
// what has that id was changed since, or was deleted for good, it is added under
// `spareId`, so that it is no edit of that one.
export function added(
  { stored, noted }: Entry,
  id: string,
  kept: Content & { updated: number },
  spareId: string,
): Left | undefined {
  if (stored && ('score' in stored || 'song' in stored)) {
    if (isSameContent(stored, kept)) {
      return stored.deleted === undefined
        ? undefined
        : { stored: putBack(stored) }
    }
  }
  const isFree = !stored && !noted?.gone
  const free = isFree ? id : spareId
  return { stored: { ...storedContent(kept, free), updated: kept.updated } }
}
