// How syncing reads and writes what is beside the scores: books, what is written
// on their pages, and scans, each by its record in `besides.ts`. Every write is
// one transaction, and is made only where the record is as syncing saw it.

import { partsOf } from '@gakufu/pages'
import {
  isAlike,
  NewerContent,
  type AnyContent,
  type KeptContent,
  type Local,
  type LocalLibrary,
  type OfPages,
} from '@gakufu/place'
import {
  BESIDES,
  besideOfMarks,
  besideOfScan,
  isBesideId,
  marksId,
  scanId,
  type Beside,
  type Held,
} from '../besides.ts'
import { BOOK_BYTES } from '../book/bookKeys.ts'
import { listOfCut } from '../book/bookList.ts'
import { linesOnPage, putLines } from '../book/keptMarks.ts'
import { linesTogether } from '../book/lines.ts'
import type { PackedBook } from '../book/packs.ts'
import { putKeptBook } from '../book/putBook.ts'
import { inTransaction, read, readAll } from '../book/reading.ts'
import { BOOKS, LISTS, MARKS, type StoredBook } from '../db.ts'
import type { ScoreList } from '../lists.ts'
import {
  isInStep,
  markHere,
  markOf,
  type Noted,
  type StoredPiece,
} from '../stored.ts'
import {
  booksTogether,
  linesIn,
  marksContent,
  ofKind,
  type BookContent,
  type MarksContent,
  type PieceContent,
  type ScanContent,
} from './ofPages.ts'

const STORES = [
  BOOKS,
  BOOK_BYTES,
  MARKS,
  'pieces',
  'sources',
  BESIDES,
  'noted',
  LISTS,
]

// One of these as syncing sees it. `isNeeded` says that a score here, which is
// not deleted, is of it.
export function localOfBeside(
  { beside, noted }: { beside: Beside; noted: Noted | undefined },
  isNeeded: boolean,
): Local {
  const isNew = noted?.rev === undefined
  return {
    id: beside.id,
    isDeleted: false,
    updated: beside.updated,
    rev: noted?.rev,
    isChanged: isNew
      ? noted?.sending !== undefined || isNeeded
      : !isInStep({ stored: beside, noted }) ||
        (noted.isAway === true && isNeeded),
    written: beside.written,
    sending: noted?.sending,
    files: beside.files,
    isHeld: beside.held !== undefined,
  }
}

// What one device alone knows of a book.
function sentOf(stored: StoredBook): BookContent {
  const { begun: _, isBrought: __, wanted: ___, ...book } = stored
  return { kind: 'book', book }
}

async function contentHere(
  transaction: IDBTransaction,
  beside: Beside,
): Promise<BookContent | MarksContent | ScanContent | undefined> {
  const { kind, of } = beside
  if (kind === 'scan') {
    const { scan } = beside
    return { kind, score: of, ...(scan && { scan }) }
  }
  if (kind === 'marks') {
    const { page } = beside
    return marksContent(of, page, await linesOnPage(transaction, of, page))
  }
  const book = await read<StoredBook>(transaction, BOOKS, of)
  return book && sentOf(book)
}

// What is here of one, where it is as syncing saw it.
function readBeside(seen: Local): Promise<AnyContent | undefined> {
  return inTransaction(STORES, 'readonly', async (transaction) => {
    const beside = await read<Beside>(transaction, BESIDES, seen.id)
    if (!beside || markOf(beside) !== seen.written) return undefined
    const pages = await contentHere(transaction, beside)
    return pages && { pages }
  })
}

// Puts a book as another device has it, or as the two make it. What is here of
// a page that has another picture by now goes, to be fetched when it is opened.
async function putBookHere(
  transaction: IDBTransaction,
  book: PackedBook,
): Promise<Beside> {
  const before = await read<StoredBook>(transaction, BOOKS, book.id)
  const { isBrought, wanted } = before ?? { isBrought: true, wanted: [] }
  const versions = new Map(
    before?.pages.map(({ number, version }) => [number, version]),
  )
  for (const { number, version } of book.pages) {
    if (versions.has(number) && versions.get(number) !== version) {
      const key = [book.id, 'cleaned', number]
      transaction.objectStore(BOOK_BYTES).delete(key)
    }
  }
  await listPieces(transaction, book, before)
  return putKeptBook(transaction, {
    ...book,
    ...(isBrought && { isBrought }),
    ...(wanted && { wanted }),
  })
}

// Puts the pieces that a book was cut into on another device in its list here.
async function listPieces(
  transaction: IDBTransaction,
  book: PackedBook,
  before: StoredBook | undefined,
): Promise<void> {
  const { id } = book
  const list = await read<ScoreList>(transaction, LISTS, id)
  const pieces = await readAll<StoredPiece>(transaction, 'pieces')
  const ofBook = pieces.filter(({ piece }) => piece.book === id)
  const listed = listOfCut(list, book, before, ofBook)
  if (listed) transaction.objectStore(LISTS).put(listed)
}

// Notes in the list of a book that a score is all of its pages, for one that
// came after the book did.
async function listWhole(id: string, { piece }: PieceContent): Promise<void> {
  if (piece.parts) return
  await inTransaction([LISTS], 'readwrite', async (transaction) => {
    const list = await read<ScoreList>(transaction, LISTS, piece.book)
    if (!list?.book || list.book.whole !== undefined) return
    const book = { ...list.book, whole: id }
    transaction.objectStore(LISTS).put({ ...list, book })
  })
}

type Taken = KeptContent & { pages: OfPages }

// What both have been changed since, where this device's was changed too.
type Joined = { seen: Local; base: AnyContent | undefined }

// Stores what the place has, or with `joined` what is made of that and of what
// is here, and gives the record beside it. Lines are always put to those that
// are here, since one may have been written this moment.
async function putHere(
  transaction: IDBTransaction,
  theirs: Taken,
  joined: Joined | undefined,
): Promise<Beside> {
  const isOursLater =
    joined !== undefined && joined.seen.updated > theirs.updated
  const book = ofKind(theirs, 'book')?.book
  if (book) {
    const here = joined && (await read<StoredBook>(transaction, BOOKS, book.id))
    const both = here && {
      ours: sentOf(here).book,
      theirs: book,
      base: ofKind(joined.base, 'book')?.book,
      isOursLater,
    }
    const put = both ? booksTogether(both) : book
    return putBookHere(transaction, put)
  }
  const besides = transaction.objectStore(BESIDES)
  const marks = ofKind(theirs, 'marks')
  if (marks) {
    const { book: of, page } = marks
    const here = await linesOnPage(transaction, of, page)
    putLines(transaction, of, page, linesTogether(here, linesIn(marks)))
    const beside = besideOfMarks(of, page)
    besides.put(beside)
    return beside
  }
  const content = ofKind(theirs, 'scan')
  if (!content) throw new NewerContent('No such kind of pages')
  const { score, scan } = content
  const here = await read<Beside>(transaction, BESIDES, scanId(score))
  if (isOursLater && here) return here
  const file = here?.kind === 'scan' ? here.scan?.file.id : undefined
  if (file !== scan?.file.id) transaction.objectStore('sources').delete(score)
  const beside = besideOfScan(score, scan)
  besides.put(beside)
  return beside
}

// Brings what the place has as revision `rev` here: as it is, or none for what
// was deleted there, or with `joined` as one with what is here. `goOn` throws
// where syncing may not go on. It resolves with whether that was done.
//
// What another device cleared stays here while a score here may still need it,
// and goes with that.
function bringBeside(
  id: string,
  theirs: Taken | undefined,
  rev: number,
  seen: Local | undefined,
  joined: Joined | undefined,
  goOn: () => void,
): Promise<boolean> {
  return inTransaction(STORES, 'readwrite', async (transaction) => {
    const notes = transaction.objectStore('noted')
    const beside = await read<Beside>(transaction, BESIDES, id)
    const noted = await read<Noted>(transaction, 'noted', id)
    if (markHere({ stored: beside, noted }) !== seen?.written) return false
    goOn()
    if (!theirs) {
      const holds = seen?.written
      const { gone, drops } = noted ?? {}
      notes.put({
        id,
        rev,
        ...(holds !== undefined && { holds }),
        ...(beside ? { isAway: true } : { ...(gone && { gone }) }),
        ...(drops && { drops }),
      })
      return true
    }
    const put = await putHere(transaction, theirs, joined)
    const now = await contentHere(transaction, put)
    const isTheirs = isAlike(now, theirs.pages)
    const updated = isTheirs
      ? theirs.updated
      : Math.max(theirs.updated, seen?.updated ?? 0)
    transaction.objectStore(BESIDES).put({ ...put, updated })
    notes.put({ id, rev, ...(isTheirs && { holds: markOf(put) }) })
    return true
  })
}

// Notes that the place lacks files that one of these names, or that they are to
// be sent again.
async function filesLacking(id: string): Promise<void> {
  await inTransaction([BESIDES, 'noted'], 'readwrite', async (transaction) => {
    const beside = await read<Beside>(transaction, BESIDES, id)
    const noted = await read<Noted>(transaction, 'noted', id)
    if (beside) {
      const held: Held = 'unsure'
      transaction.objectStore(BESIDES).put({ ...beside, held })
    }
    if (!noted) return
    const { sending: _, ...rest } = noted
    transaction.objectStore('noted').put(rest)
  })
}

// Whether something written on the pages of a score is still to be sent.
async function hasUnsentLines(id: string): Promise<boolean> {
  const stores = ['pieces', BOOKS, BESIDES, 'noted']
  return inTransaction(stores, 'readonly', async (transaction) => {
    const stored = await read<StoredPiece>(transaction, 'pieces', id)
    const of = stored?.piece.book ?? ''
    const book = await read<StoredBook>(transaction, BOOKS, of)
    if (!stored || !book) return false
    for (const { page } of partsOf(stored.piece, book)) {
      const marks = marksId(of, book.pages[page]?.number ?? 0)
      const beside = await read<Beside>(transaction, BESIDES, marks)
      const noted = await read<Noted>(transaction, 'noted', marks)
      if (beside && !isInStep({ stored: beside, noted })) return true
    }
    return false
  })
}

// The library as syncing reads and writes it, with what is beside the scores.
// `scores` does it for the scores. `goOn` resolves where syncing may go on, and
// `stopped` is aborted once it may not.
export function withBesides(
  scores: Omit<LocalLibrary, 'noteFilesLacking'>,
  goOn: () => Promise<void>,
  stopped: AbortSignal,
): LocalLibrary {
  const bring = async (...given: Parameters<typeof bringBeside>) => {
    await goOn()
    return bringBeside(...given)
  }
  const mayGoOn = () => stopped.throwIfAborted()
  return {
    ...scores,
    read: (seen) =>
      isBesideId(seen.id) ? readBeside(seen) : scores.read(seen),
    async take(id, kept, rev, seen, as) {
      if (isBesideId(id)) {
        const theirs = kept && 'pages' in kept ? kept : undefined
        return bring(id, theirs, rev, seen, undefined, mayGoOn)
      }
      // A line written here outlives a deletion made elsewhere, as an edit does,
      // but not one for good of what was deleted here too.
      const isOver = as === 'forGood' && seen?.isDeleted === true
      if (!kept && seen && !isOver && (await hasUnsentLines(id))) {
        return scores.standOn(seen, rev, false)
      }
      const isTaken = await scores.take(id, kept, rev, seen, as)
      const piece = kept && ofKind(kept, 'piece')
      if (isTaken && piece) await listWhole(id, piece)
      return isTaken
    },
    join: async (seen, theirs, base, rev) =>
      isBesideId(seen.id)
        ? bring(seen.id, theirs, rev, seen, { seen, base }, mayGoOn)
        : scores.join(seen, theirs, base, rev),
    async noteFilesLacking(seen) {
      await goOn()
      await filesLacking(seen.id)
    },
  }
}
