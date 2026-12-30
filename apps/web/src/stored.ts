// A score as the library stores it, of notes or of a book's pages, what
// syncing with a place notes of it, and what each thing its owner does to it
// makes of the record. Nothing here touches the browser's storage.

import type { Instrument, Score } from '@gakufu/core'
import type { PagesPiece } from '@gakufu/pages'

export type Stored = {
  id: string
  title: string
  // When its owner last changed it, on whichever device.
  updated: number
  score: Score
  // When it was deleted, for one that can still be put back.
  deleted?: number
  // A mark made anew each time the record is written in this browser:
  // edited, deleted, put back, or replaced by what a place had. Whoever
  // read it tells by this whether it is still as they read it. A record
  // from before there were marks has none.
  written?: string
}

// A score that is pages of a book, as the library stores it: which pages, and
// no notes. It stays on this device.
export type StoredPiece = Omit<Stored, 'score'> & {
  piece: PagesPiece
  // How many pages it is on.
  pages: number
}

// What the library shows of a stored score. It is kept beside the score
// and written with it, so the library lists every score without reading
// any: a long score is megabytes.
export type Listed = {
  id: string
  title: string
  updated: number
  // Each part's instrument, in order.
  instruments: Instrument[]
  measures: number
  // How many pages it is on, for a score that is pages and has no notes.
  pages?: number
  // When it was deleted, for one that can still be put back.
  deleted?: number
  // The mark of the record it is of, for a record that has one.
  written?: string
}

export function listingOf(stored: Kept): Listed {
  const { id, title, updated, deleted, written } = stored
  const held =
    'piece' in stored
      ? { instruments: [], measures: 0, pages: stored.pages }
      : {
          instruments: stored.score.parts.map((part) => part.instrument),
          measures: stored.score.measures.length,
        }
  return {
    id,
    title,
    updated,
    ...held,
    ...(deleted === undefined ? {} : { deleted }),
    ...(written === undefined ? {} : { written }),
  }
}

// What syncing with a place has noted of a score, under the score's id. It
// is a record of its own, so that storing a score is one write that reads
// nothing and leaves this as it is.
export type Noted = {
  id: string
  // The place's revision the score was last brought into step with, if it
  // ever was.
  rev?: number
  // The mark of the record that revision is of. With another mark on the
  // record, or none noted, the place is still to be told of the score.
  holds?: string
  // The write to the place whose answer has not come: the revision it
  // makes, the hash of what was sent, and the mark of the record sent.
  sending?: { rev: number; hash: string; written: string }
  // The place's newer revision, known of and not taken yet: it waits for
  // the score, which is open.
  waiting?: number
}

// A score's record and what syncing has noted of it, read at one moment.
export type Entry = { stored: Stored | undefined; noted: Noted | undefined }

// The records a write of syncing's leaves, of the two a score has.
export type Left = { stored?: Stored; noted?: Noted }

// What has a record's mark: the record, and what the library shows of it.
type Marked = Pick<Stored, 'written'>

// The mark of a record, which is the same for every record without one and
// where there is no record.
export function markOf(stored: Marked | undefined): string {
  return stored?.written ?? ''
}

// Whether a place has the score as its record is.
export function isInStep({
  stored,
  noted,
}: {
  stored: Marked | undefined
  noted: Noted | undefined
}): boolean {
  return noted?.rev !== undefined && noted.holds === markOf(stored)
}

// Whether a place has the score as it is here, and nothing newer that is
// known of.
export function isKeptAtPlace(entry: {
  stored: Marked | undefined
  noted: Noted | undefined
}): boolean {
  return isInStep(entry) && entry.noted?.waiting === undefined
}

// Whether a place may still have a deleted score as it was before: it has
// not been told, or a write to it was sent and nothing came back.
export function isToBeTold(entry: {
  stored: Marked | undefined
  noted: Noted | undefined
}): boolean {
  const { rev, sending } = entry.noted ?? {}
  return sending !== undefined || (rev !== undefined && !isInStep(entry))
}

// A mark no other write has. It is random, since a write that reads
// nothing has nothing to count on from.
function newMark(): string {
  return crypto.getRandomValues(new Uint32Array(2)).join('-')
}

// A score as it is stored now, over whatever is there.
export function storedNew(score: Score): Stored {
  return {
    id: score.id,
    title: score.title,
    updated: Date.now(),
    score,
    written: newMark(),
  }
}

// A score that is pages, as it is stored now.
export function storedPiece(piece: PagesPiece, pages: number): StoredPiece {
  return {
    id: piece.id,
    title: piece.title,
    updated: Date.now(),
    piece,
    pages,
    written: newMark(),
  }
}

// What the library has under a score's id.
export type Kept = Stored | StoredPiece

export function deletedNow<Record extends Kept>(record: Record): Record {
  return { ...record, deleted: Date.now(), written: newMark() }
}

// A deleted score put back as it is stored.
export function putBack<Record extends Kept>(record: Record): Record {
  const back = { ...record, written: newMark() }
  delete back.deleted
  return back
}
