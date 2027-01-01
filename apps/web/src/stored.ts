// A score as the library stores it, of notes or of a book's pages, or a song
// sheet, what syncing with a place notes of it, and what each thing its owner
// does to it makes of the record. Nothing here touches the browser's storage.

import {
  comparedCount,
  wasUnsureFrom,
  type Instrument,
  type Score,
} from '@gakufu/core'
import type { PagesPiece } from '@gakufu/pages'
import type { Content } from '@gakufu/place'
import type { Song } from '@gakufu/song'
import type { Beside } from './besides.ts'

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
// no notes.
export type StoredPiece = Omit<Stored, 'score'> & {
  piece: PagesPiece
  // How many pages it is on.
  pages: number
}

// A song sheet as the library stores it.
export type StoredSong = Omit<Stored, 'score'> & { song: Song }

// What the library stores of what syncs and goes in a link: a score of notes,
// or a song sheet.
export type StoredContent = Stored | StoredSong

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
  // How many issues are left in it, for a score with a measure that the reading
  // of its pages was in doubt of. What counts them is not there each time a score
  // is stored, so they are counted once the library shows it.
  issues?: number | 'uncounted'
  // How many of its measures were compared with the original pages, for a score
  // where any was.
  compared?: number
  // Whether it has original pages. It is known from the record of those, and is
  // said as the list is read.
  hasPages?: true
  // How many pages it is on, for a score that is pages and has no notes, and of
  // which book.
  pages?: number
  book?: string
  // For a song sheet, which has no notes either: whose song it is.
  song?: { artist?: string }
  // When it was deleted, for one that can still be put back.
  deleted?: number
  // The mark of the record it is of, for a record that has one.
  written?: string
}

// What the library's list says of what is in a record.
function heldIn(
  stored: Kept,
): Pick<
  Listed,
  'instruments' | 'measures' | 'issues' | 'compared' | 'pages' | 'book' | 'song'
> {
  if ('piece' in stored) {
    const { piece, pages } = stored
    return { instruments: [], measures: 0, pages, book: piece.book }
  }
  if ('song' in stored) {
    const { artist } = stored.song
    return { instruments: [], measures: 0, song: { ...(artist && { artist }) } }
  }
  const compared = comparedCount(stored.score)
  return {
    instruments: stored.score.parts.map((part) => part.instrument),
    measures: stored.score.measures.length,
    ...(wasUnsureFrom(stored.score, 'page') && { issues: 'uncounted' }),
    ...(compared > 0 && { compared }),
  }
}

export function listingOf(stored: Kept): Listed {
  const { id, title, updated, deleted, written } = stored
  return {
    id,
    title,
    updated,
    ...heldIn(stored),
    ...(deleted === undefined ? {} : { deleted }),
    ...(written === undefined ? {} : { written }),
  }
}

// Whether something in the library is a score with notes, and neither pages
// nor a song sheet.
export function isOfNotes({ pages, song }: Listed): boolean {
  return pages === undefined && song === undefined
}

// What syncing with a place has noted of a score, or of whatever else syncs,
// under its id.
// It is a record of its own, so that storing a score is one write that reads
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
  // For a score that was deleted for good and is here no longer: the mark
  // its record had, and when it was deleted. Once its record is stored
  // again, as by a tab that still has it open, that record's mark counts.
  // `isForGood` says that other devices are to clear it too.
  gone?: { written: string; deleted: number; isForGood?: true }
  // Another device deleted it for good, so it is not kept to be put back here.
  isToBeCleared?: true
  // The place no longer has it: another device cleared a book, or a score with
  // a scan. It is sent again where something here still needs it.
  isAway?: true
  // The files to take away from the place, once that was told that what named
  // them is gone.
  drops?: string[]
}

// What is noted of a score that is here no longer.
export type Gone = Noted & Required<Pick<Noted, 'gone'>>

// A score's record, or that of something beside the scores, and what syncing
// has noted of it, read at one moment.
export type Entry = {
  stored: Kept | Beside | undefined
  noted: Noted | undefined
}

// The records a write of syncing's leaves, of the two a score has.
export type Left = { stored?: Kept; noted?: Noted }

// What has a record's mark: the record, and what the library shows of it.
type Marked = Pick<Stored, 'written'>

// The mark of a record, which is the same for every record without one.
export function markOf(stored: Marked): string {
  return stored.written ?? ''
}

// The mark of a score here: its record's, or the one left of a record that
// was cleared. A score that never was here has none.
export function markHere({
  stored,
  noted,
}: {
  stored: Marked | undefined
  noted: Noted | undefined
}): string | undefined {
  return stored ? markOf(stored) : noted?.gone?.written
}

// Whether a place has the score as its record is.
export function isInStep(entry: {
  stored: Marked | undefined
  noted: Noted | undefined
}): boolean {
  const { noted } = entry
  return noted?.rev !== undefined && noted.holds === markHere(entry)
}

// Whether a place has the score as it is here, and nothing newer that is
// known of.
export function isKeptAtPlace(entry: {
  stored: Marked | undefined
  noted: Noted | undefined
}): boolean {
  return isInStep(entry) && entry.noted?.waiting === undefined
}

// The same of what is beside a score, with the files it names.
export function isBesideKept(one: {
  beside: Beside
  noted: Noted | undefined
}): boolean {
  const { beside, noted } = one
  return !beside.held && isKeptAtPlace({ stored: beside, noted })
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

// How long a deleted score can be put back, its pages with it. It stays well
// under the 31 days for which a place keeps a file that nothing names.
const DELETED_FOR = 14 * 24 * 60 * 60 * 1000

// When a score deleted then can no longer be put back.
export function undoEnds(deleted: number): number {
  return deleted + DELETED_FOR
}

export function isPastUndo(deleted: number): boolean {
  return undoEnds(deleted) <= Date.now()
}

// Whether what is noted of a score that is here no longer has done its work.
// Until the place is told of the deletion, the note is what tells it. Until
// the 14 days are over, another device may have the score in its trash:
// one stored here under its id would be sent as an edit of it and replace it
// there.
export function isNoteOver(noted: Gone): boolean {
  return (
    !isToBeTold({ stored: undefined, noted }) && isPastUndo(noted.gone.deleted)
  )
}

// What stays noted of a deleted score as its record is cleared, or nothing
// where no place has had it or its note would be over. That it was deleted for
// good is one more change to tell the place of, for the other devices.
export function goneOf(
  stored: Marked & { deleted: number },
  noted: Noted | undefined,
  isForGood = false,
): Gone | undefined {
  if (noted?.rev === undefined && !noted?.sending) return undefined
  const { deleted } = stored
  const gone: Gone = {
    ...noted,
    gone: isForGood
      ? { written: newMark(), deleted, isForGood }
      : { written: markOf(stored), deleted },
  }
  return isNoteOver(gone) ? undefined : gone
}

// A mark no other write has. It is random, since a write that reads
// nothing has nothing to count on from.
export function newMark(): string {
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

// A song sheet, as it is stored now.
export function storedSong(song: Song): StoredSong {
  return {
    id: song.id,
    title: song.title,
    updated: Date.now(),
    song,
    written: newMark(),
  }
}

// A score or a song as it is stored now, under an id that may be another than
// its own.
export function storedContent(content: Content, id: string): StoredContent {
  return 'song' in content
    ? storedSong({ ...content.song, id })
    : storedNew({ ...content.score, id })
}

// What the library has under a score's id.
export type Kept = StoredContent | StoredPiece

// Scores that are deleted together are given one time.
export function deletedNow<Record extends Kept>(
  record: Record,
  now = Date.now(),
): Record {
  return { ...record, deleted: now, written: newMark() }
}

// A deleted score put back as it is stored.
export function putBack<Record extends Kept>(record: Record): Record {
  const back = { ...record, written: newMark() }
  delete back.deleted
  return back
}
