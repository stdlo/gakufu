// The library: every score, kept in the browser's IndexedDB with a list of
// them all, for a score recognized from pages, those pages, what syncing
// with a place has noted of each, the lists the user puts scores in, the books
// whose pages are scores as they are, which `book/changeBooks.ts` keeps, what
// is written on those pages, which `book/keptMarks.ts` does, song sheets, which
// `song/changeSongs.ts` does, and a record beside each thing but a score that
// syncs, as `besides.ts` has it.

import {
  fromOlderVersion,
  SCHEMA_VERSION,
  type ImportReport,
  type Score,
  type VersionedScore,
} from '@gakufu/core'
import type { Layout } from '@gakufu/omr-client'
import type { Content } from '@gakufu/place'
import { withUnsureOfPages } from '@gakufu/reader/pages'
import {
  allScans,
  BESIDES,
  besideOfBook,
  besideOfMarks,
  besideOfScan,
  bookId,
  isBesideId,
  marksOf,
  now,
  scanId,
  isOfScan,
  type Beside,
} from './besides.ts'
import { BOOK_BYTES, keysOf } from './book/bookKeys.ts'
import type { PackedBook } from './book/packs.ts'
import {
  clearDeletedLists,
  forgetDeletedList,
  keepDeletedList,
} from './deletedLists.ts'
import { keepHidden } from './hiddenPages.ts'
import { askToKeep } from './keeping.ts'
import {
  copiesLeft,
  dropCopyOf,
  keepCopy,
  type CopyLeft,
} from './leavingCopy.ts'
import { withMade, withoutGone, type ScoreList } from './lists.ts'
import { keepOpen } from './openBooks.ts'
import { forgetOpened } from './opened.ts'
import { keepPlace } from './places.ts'
import {
  deletedNow,
  goneOf,
  isNoteOver,
  isPastUndo,
  isToBeTold,
  listingOf,
  newMark,
  markOf,
  putBack,
  storedContent,
  storedNew,
  type Entry,
  type Gone,
  type Kept,
  type Left,
  type Listed,
  type Noted,
  type Stored,
  type StoredContent,
  type StoredPiece,
} from './stored.ts'

export type { Listed, Stored }

// The pages a score was recognized from, under the score's id.
export type Source = { id: string; pages: Blob[]; layout: Layout }

// What an import left out of a score or changed in it, under the score's id,
// with the number each measure had then, since measures may be added to the
// score or taken out of it later.
export type KeptReport = ImportReport & { id: string; numbers: number[] }

// A page as it is stored: its bytes, and what kind of picture they are.
// Safari stores no Blob for a private window, and bytes it does.
type StoredPage = { type: string; bytes: ArrayBuffer }
// A library from before pages were stored as bytes has them as Blobs.
type StoredSource = Omit<Source, 'pages'> & { pages: (StoredPage | Blob)[] }

// What is kept under a score's id: the score, which pages of a book it is, or
// the song sheet, what the library shows of it, the pages it was read from, its
// import's report, and what syncing with a place has noted of it.
const STORES = [
  'scores',
  'pieces',
  'songs',
  'listed',
  'sources',
  'reports',
  'noted',
] as const
// The lists the user makes, each under an id of its own.
export const LISTS = 'lists'
// The books that scores are pages of, each under an id of its own.
export const BOOKS = 'books'
// The soundfonts the user imports, each under its own id.
const SOUNDFONTS = 'soundfonts'
// Each line written on the pages of a book, under the book's id, the page's
// number, and the line's own id.
export const MARKS = 'marks'
type StoreName =
  | (typeof STORES)[number]
  | typeof LISTS
  | typeof BOOKS
  | typeof SOUNDFONTS
  | typeof MARKS
  | typeof BESIDES

// A book as it is stored. One that is not in the library has `begun`, when its
// pages were taken: it may be kept yet, or its pieces read into notes.
export type StoredBook = PackedBook & {
  begun?: number
  // It came from another of its owner's devices, which has what it came as.
  isBrought?: true
  // The pages that are kept on this device, each by its own number, for a book
  // that not all are of.
  wanted?: number[]
}

// A soundfont that the user imported: its own name, and its file. It is kept as
// it is, which a browser leaves on the disk until some of it is read. Safari
// keeps no file in a private window, and refuses.
export type KeptSoundfont = { id: string; name: string; file: File }

// Where, before the unsure measures were marked in the score itself, the
// recognized measures were kept that the user had passed as right.
const CHECKED = 'checked'

// Marks, in every stored score that was read from pages, the measures the
// engine was unsure of and nobody had passed, which until now were worked
// out from the pages each time. The store of the passed ones then goes, and
// `then` is called.
function markUnsureOfPages(
  database: IDBDatabase,
  upgrade: IDBTransaction,
  then: () => void,
): void {
  const scores = upgrade.objectStore('scores')
  const checked = upgrade.objectStore(CHECKED)
  // One at a time, since each holds the images of its pages.
  const sources = upgrade.objectStore('sources').openCursor()
  sources.onsuccess = () => {
    const cursor = sources.result
    if (!cursor) {
      database.deleteObjectStore(CHECKED)
      then()
      return
    }
    const { id, layout }: Source = cursor.value
    const passed: IDBRequest<{ measures: number[] } | undefined> =
      checked.get(id)
    passed.onsuccess = () => {
      const stored: IDBRequest<Stored | undefined> = scores.get(id)
      stored.onsuccess = () => {
        if (stored.result) {
          const { score } = stored.result
          const marked = withUnsureOfPages(
            score,
            layout,
            passed.result?.measures,
          )
          scores.put({ ...stored.result, score: marked })
        }
        cursor.continue()
      }
    }
  }
}

// Rewrites every stored score that an older Gakufu made as this one holds
// it, so that a score read from the library is always of this version, and
// puts every score on the library's list as it is then, the deleted ones
// too. It goes one at a time, so no more than one is in memory.
function bringScoresUp(upgrade: IDBTransaction): void {
  const listed = upgrade.objectStore('listed')
  const scores = upgrade.objectStore('scores').openCursor()
  scores.onsuccess = () => {
    const cursor = scores.result
    if (!cursor) return
    const stored: Omit<Stored, 'score'> & { score: VersionedScore } =
      cursor.value
    const current = { ...stored, score: fromOlderVersion(stored.score) }
    if (stored.score.schemaVersion < SCHEMA_VERSION) cursor.update(current)
    listed.put(listingOf(current))
    cursor.continue()
  }
}

// Has each book, page with writing, and scan of an earlier library synced, and
// each score that is pages name its book on the library's list.
function putBesides(upgrade: IDBTransaction): void {
  const besides = upgrade.objectStore(BESIDES)
  const books: IDBRequest<StoredBook[]> = upgrade.objectStore(BOOKS).getAll()
  books.onsuccess = () => {
    for (const { id, begun } of books.result) {
      if (begun === undefined) besides.put(besideOfBook(id, [], 'toSend'))
    }
  }
  const pieces: IDBRequest<StoredPiece[]> = upgrade
    .objectStore('pieces')
    .getAll()
  pieces.onsuccess = () => {
    for (const piece of pieces.result) putRecord(upgrade, piece)
  }
  const marks = upgrade.objectStore(MARKS).getAllKeys()
  marks.onsuccess = () => {
    for (const key of marks.result) {
      const [book, page] = Array.isArray(key) ? key : []
      if (typeof book === 'string' && typeof page === 'number') {
        besides.put(besideOfMarks(book, page))
      }
    }
  }
  const sources = upgrade.objectStore('sources').getAllKeys()
  sources.onsuccess = () => {
    for (const id of sources.result) {
      besides.put(besideOfScan(String(id), 'toSend'))
    }
  }
}

// The version of the library's database. Version 2 kept the scores, their
// pages, and the measures passed as right in a store of their own. Version 3
// kept what an import left out and marked the unsure measures in the
// scores, and version 4 the scores with their held syllables. Test builds
// had a version 3 and a version 4 of their own with the list of scores.
// Version 5 kept all of that, version 6 the lists that scores are put in,
// version 7 the scores with grace notes and the other marks that came with
// them, version 8 what syncing with a place has noted of each, version 9 the
// soundfonts, version 10 the scores with notes in parentheses, version 11 the
// books and the scores that are pages of them, version 13 what is written on
// those pages, version 14 the scores with slashes, and version 15 the song
// sheets. Version 16 stores nothing in another way: it ends the use of the
// library by a tab of the Gakufu before it, which would save an open song over
// what syncing had put there from another device. A new version of the score
// needs one of the library too, since its scores are brought up to it only
// here. Version 17 has the records beside the scores, by which books, what is
// written on them, and scans are synced, and version 18 the scores whose
// measures are compared with their pages.
const VERSION = 18

// Brings a library of any earlier version to this one and loses nothing of
// it: the pages and the reports stay as they are stored.
function upgrade(database: IDBDatabase, transaction: IDBTransaction): void {
  const names = database.objectStoreNames
  for (const name of [...STORES, LISTS, BOOKS, SOUNDFONTS]) {
    if (!names.contains(name)) {
      database.createObjectStore(name, { keyPath: 'id' })
    }
  }
  for (const name of [BOOK_BYTES, MARKS]) {
    if (!names.contains(name)) database.createObjectStore(name)
  }
  // One after the other, since both rewrite the stored scores.
  const bringUp = () => bringScoresUp(transaction)
  if (!names.contains(BESIDES)) {
    database.createObjectStore(BESIDES, { keyPath: 'id' })
    putBesides(transaction)
  }
  if (names.contains(CHECKED)) markUnsureOfPages(database, transaction, bringUp)
  else bringUp()
}

// What is told when the user changes a score of the library, so that a
// place that keeps it can be told too.
const listeners = new Set<() => void>()

export function onLibraryChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function tellOfChange(): void {
  for (const listener of listeners) listener()
}

let opened: Promise<IDBDatabase> | undefined

function open(): Promise<IDBDatabase> {
  opened ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('gakufu', VERSION)
    request.onupgradeneeded = () => {
      if (request.transaction) upgrade(request.result, request.transaction)
    }
    request.onsuccess = () => {
      // Another tab with a newer Gakufu may need to upgrade the
      // database, which it can't while this one holds it open.
      request.result.onversionchange = () => request.result.close()
      resolve(request.result)
    }
    request.onerror = () => reject(request.error)
    request.onblocked = () =>
      reject(
        new Error(
          'An older Gakufu is open in another tab. Close it, then reload.',
        ),
      )
  })
  // A failed open is tried again the next time the library is read.
  opened.catch(() => {
    opened = undefined
  })
  return opened
}

// The stores a score's record is written to, or a song's. Each write of one
// writes it and the list in one transaction, so the library's list never says
// other than what is stored.
const RECORD = ['scores', 'songs', 'listed'] as const
// And those of a score that is pages.
export const PIECE = ['pieces', 'listed'] as const

function storeOf(stored: Kept): 'scores' | 'pieces' | 'songs' {
  if ('piece' in stored) return 'pieces'
  return 'song' in stored ? 'songs' : 'scores'
}

export function putRecord(transaction: IDBTransaction, stored: Kept): void {
  transaction.objectStore(storeOf(stored)).put(stored)
  transaction.objectStore('listed').put(listingOf(stored))
}

// Puts a copy that a page left behind in the library, unless the score has
// been saved since, and resolves with whether the browser stored it.
function putCopy(database: IDBDatabase, copy: CopyLeft): Promise<boolean> {
  return new Promise((resolve) => {
    const settled = (isStored: boolean) => {
      copy.settle(isStored)
      resolve(isStored)
    }
    const transaction = database.transaction(RECORD, 'readwrite')
    const read: IDBRequest<Listed | undefined> = transaction
      .objectStore('listed')
      .get(copy.stored.id)
    read.onsuccess = () => {
      const { updated = 0, deleted = 0 } = read.result ?? {}
      const isOlder = Math.max(updated, deleted) > copy.stored.updated
      if (!isOlder) putRecord(transaction, copy.stored)
      transaction.commit()
    }
    transaction.oncomplete = () => settled(true)
    transaction.onabort = () => settled(false)
  })
}

// The library, with every score in it that a page left a copy of as it went
// away. What is there is looked for before anything is waited for, so that a
// page that is going away does not come upon the copy it is about to make.
// One the browser has no room for is tried again whenever the library is
// asked for, and nothing is told of it until it is there.
export async function library(): Promise<IDBDatabase> {
  const copies = copiesLeft()
  const database = await open().catch((error: unknown) => {
    for (const { settle } of copies) settle(false)
    throw error
  })
  if (copies.length === 0) return database
  const areStored = await Promise.all(
    copies.map((copy) => putCopy(database, copy)),
  )
  if (areStored.includes(true)) tellOfChange()
  return database
}

// Runs one request and resolves with its result once its transaction has
// completed, which is when a write is really stored. A request the browser
// refuses aborts its transaction, which then has the reason. The commit of a
// write is asked for at once: left to itself it waits for the page to be told of
// the request's success, which a page that is going away never is, and the write
// is then dropped. The commit of a read is not asked for: Chromium would then
// call it complete before its result is there, where that is some megabytes on
// the disk.
export async function run<T>(
  name: StoreName,
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await library()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(name, mode)
    const request = action(transaction.objectStore(name))
    if (mode === 'readwrite') transaction.commit()
    transaction.oncomplete = () => resolve(request.result)
    transaction.onabort = () => reject(transaction.error)
  })
}

// What the library shows of every score, those included that were deleted
// and can be put back.
export async function listScores(): Promise<Listed[]> {
  const database = await library()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(['listed', BESIDES], 'readonly')
    const scores: IDBRequest<Listed[]> = transaction
      .objectStore('listed')
      .getAll()
    const besides: IDBRequest<Beside[]> = transaction
      .objectStore(BESIDES)
      .getAll(allScans())
    transaction.oncomplete = () => {
      const withPages = new Set(
        besides.result.filter(isOfScan).map(({ of }) => of),
      )
      resolve(
        scores.result.map((listed) =>
          withPages.has(listed.id) ? { ...listed, hasPages: true } : listed,
        ),
      )
    }
    transaction.onabort = () => reject(transaction.error)
  })
}

// The notes of those scores that are here no longer.
function goneAmong(notes: Noted[], listed: { id: string }[]): Gone[] {
  const there = new Set(listed.map(({ id }) => id))
  return notes.filter(
    (noted): noted is Gone => noted.gone !== undefined && !there.has(noted.id),
  )
}

// Every score as the library shows it, and every record beside the scores, with
// what syncing has noted of each, and what is noted of those that are here no
// longer, read at one moment. No score is read for it.
export async function listEntries(): Promise<{
  entries: { listed: Listed; noted: Noted | undefined }[]
  besides: { beside: Beside; noted: Noted | undefined }[]
  gone: Gone[]
}> {
  const database = await library()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(
      ['listed', BESIDES, 'noted'],
      'readonly',
    )
    const scores: IDBRequest<Listed[]> = transaction
      .objectStore('listed')
      .getAll()
    const besides: IDBRequest<Beside[]> = transaction
      .objectStore(BESIDES)
      .getAll()
    const notes: IDBRequest<Noted[]> = transaction.objectStore('noted').getAll()
    transaction.oncomplete = () => {
      const noted = new Map(notes.result.map((one) => [one.id, one]))
      resolve({
        entries: scores.result.map((listed) => ({
          listed,
          noted: noted.get(listed.id),
        })),
        besides: besides.result.map((beside) => ({
          beside,
          noted: noted.get(beside.id),
        })),
        gone: goneAmong(notes.result, [...scores.result, ...besides.result]),
      })
    }
    transaction.onabort = () => reject(transaction.error)
  })
}

// One score as the library shows it, and the record of its scan where it has
// one, each with what syncing has noted of it, read at one moment.
export async function loadEntry(id: string): Promise<{
  listed: Listed | undefined
  noted: Noted | undefined
  scan?: { beside: Beside; noted: Noted | undefined }
}> {
  const database = await library()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(
      ['listed', 'noted', BESIDES],
      'readonly',
    )
    const listed: IDBRequest<Listed | undefined> = transaction
      .objectStore('listed')
      .get(id)
    const noted: IDBRequest<Noted | undefined> = transaction
      .objectStore('noted')
      .get(id)
    const beside: IDBRequest<Beside | undefined> = transaction
      .objectStore(BESIDES)
      .get(scanId(id))
    const scanNoted: IDBRequest<Noted | undefined> = transaction
      .objectStore('noted')
      .get(scanId(id))
    transaction.oncomplete = () => {
      const scan = beside.result && {
        beside: beside.result,
        noted: scanNoted.result,
      }
      resolve({
        listed: listed.result,
        noted: noted.result,
        ...(scan && { scan }),
      })
    }
    transaction.onabort = () => reject(transaction.error)
  })
}

// A score, unless it is deleted.
export async function loadScore(id: string): Promise<Stored | undefined> {
  const stored = await run<Stored | undefined>('scores', 'readonly', (store) =>
    store.get(id),
  )
  return stored?.deleted === undefined ? stored : undefined
}

// Starts a change to the scores and to the library's list of them, which may
// go by what syncing has noted. `put` is the last of the change, and commits
// it for the reason that `run` does.
function writing(database: IDBDatabase): {
  transaction: IDBTransaction
  scores: IDBObjectStore
  listed: IDBObjectStore
  noted: IDBObjectStore
  put: (stored: StoredContent) => void
} {
  const transaction = database.transaction([...RECORD, 'noted'], 'readwrite')
  return {
    transaction,
    scores: transaction.objectStore('scores'),
    listed: transaction.objectStore('listed'),
    noted: transaction.objectStore('noted'),
    put: (stored) => {
      putRecord(transaction, stored)
      transaction.commit()
    },
  }
}

// Stores a record over whatever is there. It reads nothing first, with or
// without a place: a page that is going away gets no second step.
async function storeRecord(record: StoredContent): Promise<void> {
  const database = await library()
  return new Promise((resolve, reject) => {
    const { transaction, put } = writing(database)
    put(record)
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
  })
}

// Stores a score and asks nothing, as for the samples of a first visit. One
// that was deleted while it was open in another tab is in the library again.
export function storeScore(score: Score): Promise<void> {
  return storeRecord(storedNew(score))
}

// Stores a score the library lacks, as a sample score that is asked for
// again, and leaves one that is there as it is. One that was deleted and can
// still be put back is put back as it is stored. It resolves with the id the
// score has here: its own, unless one deleted for good still has that. The
// library is read and written in one transaction, so another tab can't store
// the score in between.
export async function storeLacking(score: Score): Promise<string> {
  const database = await library()
  const keptAs = await new Promise<string>((resolve, reject) => {
    const { transaction, scores, noted, put } = writing(database)
    const read: IDBRequest<Stored | undefined> = scores.get(score.id)
    const note: IDBRequest<Noted | undefined> = noted.get(score.id)
    let { id } = score
    note.onsuccess = () => {
      if (!read.result) {
        if (note.result?.gone) id = newId()
        put(storedNew({ ...score, id }))
      } else if (read.result.deleted !== undefined) put(putBack(read.result))
    }
    transaction.oncomplete = () => resolve(id)
    transaction.onabort = () => reject(transaction.error)
  })
  tellOfChange()
  return keptAs
}

// Stores the record of a score or a song of the user's own, which makes the
// library worth keeping.
export async function saveRecord(record: StoredContent): Promise<void> {
  await storeRecord(record)
  tellOfChange()
  // The score is stored whatever the browser answers.
  void askToKeep().catch(() => undefined)
}

export function saveScore(score: Score): Promise<void> {
  return saveRecord(storedNew(score))
}

// Saves the open score or song for the last time, as it is left or its page
// goes away. A copy of the same record is there until it is stored, since the
// page may be gone before that.
export async function saveLeaving(record: StoredContent): Promise<void> {
  const saved = saveRecord(record)
  const dropCopy = keepCopy(record)
  await saved
  dropCopy()
}

// Stores a copy of a score of the user's own, with the pages and the import's
// report that are kept beside the one it is of. All of it is written in one
// transaction, so a copy that doesn't fit in the browser's storage leaves
// nothing behind. What syncing has noted of the first is not the copy's: no
// place has that yet.
export async function saveCopyOf(id: string, copy: Score): Promise<void> {
  const database = await library()
  await new Promise<void>((resolve, reject) => {
    const kept = ['sources', 'reports'] as const
    const transaction = database.transaction(
      [...RECORD, ...kept, BESIDES],
      'readwrite',
    )
    putRecord(transaction, storedNew(copy))
    for (const name of kept) {
      const store = transaction.objectStore(name)
      const read: IDBRequest<StoredSource | KeptReport | undefined> =
        store.get(id)
      read.onsuccess = () => {
        if (read.result) store.put({ ...read.result, id: copy.id })
      }
    }
    // The copy's scan is the same file at the place, once that has it.
    const besides = transaction.objectStore(BESIDES)
    const beside: IDBRequest<Beside | undefined> = besides.get(scanId(id))
    beside.onsuccess = () => {
      if (beside.result?.kind !== 'scan') return
      const { scan, held } = beside.result
      besides.put(besideOfScan(copy.id, held ? 'toSend' : scan))
    }
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
  })
  tellOfChange()
  // The score is stored whatever the browser answers.
  void askToKeep().catch(() => undefined)
}

// What tells one score of the library from another.
export type Named = Pick<Stored, 'id' | 'title' | 'deleted'>

// The library's own score that one from a link seems to be, or its own song:
// the one with its id, or else with its title.
function likeOf(library: Listed[], content: Content): Named | undefined {
  const isSong = 'song' in content
  const linked = isSong ? content.song : content.score
  const there = library.filter(
    (listed) =>
      listed.deleted === undefined &&
      listed.pages === undefined &&
      (listed.song !== undefined) === isSong,
  )
  return (
    there.find(({ id }) => id === linked.id) ??
    there.find(({ title }) => title === linked.title)
  )
}

export async function findLike(content: Content): Promise<Named | undefined> {
  return likeOf(await listScores(), content)
}

// Stores a score or a song from a link, and resolves with the id it is kept as.
// That is its own unless a score here has it, a deleted one included, or one
// deleted for good still does, so that nothing is ever replaced, here or on
// another device. `known` is the score like it that whoever keeps it has been
// told of. When another is found, it resolves with that and stores nothing. The
// library is read and written in one transaction, so another tab can't add the
// same score in between.
export async function keepLinked(
  content: Content,
  known: string | undefined,
): Promise<{ keptAs?: string; found?: Named }> {
  const { id: ownId } = 'song' in content ? content.song : content.score
  const database = await library()
  const kept = await new Promise<{ keptAs?: string; found?: Named }>(
    (resolve, reject) => {
      const { transaction, listed, noted } = writing(database)
      // The list names every score, so none is read to look for one like it.
      const read: IDBRequest<Listed[]> = listed.getAll()
      const note: IDBRequest<Noted | undefined> = noted.get(ownId)
      let result = {}
      note.onsuccess = () => {
        const found = likeOf(read.result, content)
        if (found && found.id !== known) {
          result = { found }
          return
        }
        const isTaken =
          isBesideId(ownId) ||
          note.result?.gone !== undefined ||
          read.result.some(({ id }) => id === ownId)
        const id = isTaken ? newId() : ownId
        const stored = storedContent(content, id)
        // Added, and never put in the place of another, whatever the list
        // says.
        transaction.objectStore(storeOf(stored)).add(stored)
        listed.put(listingOf(stored))
        transaction.commit()
        result = { keptAs: id }
      }
      transaction.oncomplete = () => resolve(result)
      transaction.onabort = () => reject(transaction.error)
    },
  )
  // The score is stored whatever the browser answers.
  if (kept.keptAs) {
    tellOfChange()
    void askToKeep().catch(() => undefined)
  }
  return kept
}

// Changes a stored record in one transaction, so nothing another tab saved
// between the read and the write is lost. It resolves with whether a record
// was changed: `change` gives none to leave it as it is. When `change`
// throws, the record is left too and the error passed on.
async function changeStored(
  id: string,
  change: (stored: Stored) => Stored | undefined,
): Promise<boolean> {
  const database = await library()
  return new Promise((resolve, reject) => {
    const { transaction, scores, put } = writing(database)
    const read: IDBRequest<Stored | undefined> = scores.get(id)
    let isChanged = false
    read.onsuccess = () => {
      if (!read.result) return
      try {
        const changed = change(read.result)
        if (!changed) return
        put(changed)
        isChanged = true
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)))
        transaction.abort()
      }
    }
    transaction.oncomplete = () => resolve(isChanged)
    transaction.onabort = () => reject(transaction.error)
  })
}

// Changes a score's record, what syncing has noted of it, or both, in one
// transaction, or what it has noted of something beside the scores. `change` is given the two as they are, and gives those it
// writes anew, or nothing to leave both as they are; it resolves with
// whether anything was written. The commit is asked for with the writes:
// left to itself it waits for the page to be told of their success, and a
// tab the browser suspends just then would store them only when it wakes,
// over whatever was done since. When `change` throws, both are left and
// the error passed on.
export async function writeEntry(
  id: string,
  change: (entry: Entry) => Left | undefined,
): Promise<boolean> {
  const database = await library()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(
      [...RECORD, 'pieces', BESIDES, 'noted'],
      'readwrite',
    )
    const notes = transaction.objectStore('noted')
    const records = ['scores', 'songs', 'pieces', BESIDES].map(
      (name): IDBRequest<Entry['stored']> =>
        transaction.objectStore(name).get(id),
    )
    const noted: IDBRequest<Noted | undefined> = notes.get(id)
    let isWritten = false
    noted.onsuccess = () => {
      try {
        const stored = records.find(({ result }) => result)?.result
        const left = change({ stored, noted: noted.result })
        if (!left) return
        if (left.stored) putRecord(transaction, left.stored)
        if (left.noted) notes.put(left.noted)
        transaction.commit()
        isWritten = true
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)))
        transaction.abort()
      }
    }
    transaction.oncomplete = () => resolve(isWritten)
    transaction.onabort = () => reject(transaction.error)
  })
}

// Drops what syncing has noted of every score: none is in step with any
// place any longer. Whether the next has the files that a book or a scan names
// is then to be asked.
export async function forgetNoted(): Promise<void> {
  const database = await library()
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(['noted', BESIDES], 'readwrite')
    transaction.objectStore('noted').clear()
    const store = transaction.objectStore(BESIDES)
    const besides: IDBRequest<Beside[]> = store.getAll()
    besides.onsuccess = () => {
      for (const beside of besides.result) {
        if (beside.files.length > 0) store.put({ ...beside, held: 'unsure' })
      }
    }
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
  })
}

// What a stored score was and what it was changed to.
export type Change = { before: Score; after: Score }

// Changes a stored score. It resolves with the change, or with undefined
// when the score is no longer in the library.
export async function changeScore(
  id: string,
  change: (score: Score) => Score,
): Promise<Change | undefined> {
  let made: Change | undefined
  await changeStored(id, (stored) => {
    if (stored.deleted !== undefined) return undefined
    const after = change(stored.score)
    made = { before: stored.score, after }
    return storedNew(after)
  })
  if (made) tellOfChange()
  return made
}

// Changes the records that are kept under some ids, of notes, of pages, or of
// song sheets, in one transaction, and resolves with whether there was one of
// each.
async function changeAny(
  ids: string[],
  change: <Record extends Kept>(record: Record) => Record,
): Promise<boolean> {
  const database = await library()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction([...RECORD, 'pieces'], 'readwrite')
    let changed = 0
    for (const name of ['scores', 'pieces', 'songs']) {
      for (const id of ids) {
        const read: IDBRequest<Kept | undefined> = transaction
          .objectStore(name)
          .get(id)
        read.onsuccess = () => {
          if (!read.result) return
          putRecord(transaction, change(read.result))
          changed += 1
        }
      }
    }
    transaction.oncomplete = () => resolve(changed === ids.length)
    transaction.onabort = () => reject(transaction.error)
  })
}

// Takes things out of the library in one step, each the scores that are put back
// together: a book's, or one alone. A thing's scores have one time, which tells
// them from any other, and the first thing has the latest. They are kept with
// their pages, to be put back, until they are deleted for good or `clearDeleted`
// finds they were deleted long enough ago.
export async function deleteThings(things: string[][]): Promise<void> {
  const now = Date.now()
  const times = new Map(
    things.flatMap((ids, index) => ids.map((id) => [id, now - index] as const)),
  )
  await changeAny([...times.keys()], (record) =>
    deletedNow(record, times.get(record.id)),
  )
  tellOfChange()
}

export function deleteScores(ids: string[]): Promise<void> {
  return deleteThings([ids])
}

export function deleteScore(id: string): Promise<void> {
  return deleteScores([id])
}

// Puts deleted scores back as they are stored, which is how another tab may
// have saved them since. It resolves with whether all were still there.
export async function restoreScores(ids: string[]): Promise<boolean> {
  const areThere = await changeAny(ids, putBack)
  tellOfChange()
  return areThere
}

// How long the pages of a book are kept that were taken and neither kept nor
// done with, as when the tab was closed: another tab may still be at it.
const BEGUN_FOR = 24 * 60 * 60 * 1000

// The stores that hold a book: what it is, its pages, what is written there,
// and what syncing knows of each.
export const BOOK = [BOOKS, BOOK_BYTES, MARKS, BESIDES, 'noted'] as const

// Clears records beside the scores, and leaves a note of each that a place has
// had, as for a score. The files of those that are deleted for good are taken
// away there: `isForGood`. Another device may still put the others back, and
// the place keeps their files for a month.
function clearBesides(
  transaction: IDBTransaction,
  ids: string | IDBKeyRange,
  isForGood: boolean,
): void {
  const besides = transaction.objectStore(BESIDES)
  const noted = transaction.objectStore('noted')
  const read: IDBRequest<Beside[]> = besides.getAll(ids)
  read.onsuccess = () => {
    for (const beside of read.result) {
      const { id, files } = beside
      const note: IDBRequest<Noted | undefined> = noted.get(id)
      note.onsuccess = () => {
        besides.delete(id)
        // Its clearing is a change to tell the place of, which has no record of
        // its own, unless the place has it no longer either.
        const written = note.result?.isAway ? beside.written : newMark()
        const gone = goneOf({ written, deleted: Date.now() }, note.result)
        if (gone) noted.put({ ...gone, ...(isForGood && { drops: files }) })
        else noted.delete(id)
      }
    }
  }
}

export function deleteBook(
  transaction: IDBTransaction,
  id: string,
  isForGood = false,
): void {
  transaction.objectStore(BOOKS).delete(id)
  for (const name of [BOOK_BYTES, MARKS]) {
    transaction.objectStore(name).delete(keysOf(id))
  }
  for (const ids of [bookId(id), marksOf(id)]) {
    clearBesides(transaction, ids, isForGood)
  }
}

// A book without the scores that are cleared, in how it is cut. A piece that
// was kept as pages is then not ticked, so that it is made a score again only
// when that is asked for. One that was read into notes is only not read yet.
function withoutCleared(book: StoredBook, cleared: Set<string>): StoredBook {
  const { cutting, begun } = book
  if (!cutting) return book
  const isKept = begun === undefined
  const pieces = cutting.pieces.map((piece) => {
    const { score, ...unmade } = piece
    if (score === undefined || !cleared.has(score)) return piece
    return isKept ? { ...unmade, isTicked: false } : unmade
  })
  return { ...book, cutting: { ...cutting, pieces } }
}

// Clears the books that no score is pages of any longer, once `cleared` are
// gone, with every page of them, and has the others know of none that is gone.
// A deleted score that can still be put back keeps its book, and so does one
// that no score here was ever pages of: its scores are still to come from
// another device.
function clearBooks(
  transaction: IDBTransaction,
  cleared: Set<string>,
  isForGood: boolean,
): void {
  const store = transaction.objectStore(BOOKS)
  const pieces: IDBRequest<StoredPiece[]> = transaction
    .objectStore('pieces')
    .getAll()
  const books: IDBRequest<StoredBook[]> = store.getAll()
  books.onsuccess = () => {
    const booksOf = (areCleared: boolean) =>
      new Set(
        pieces.result
          .filter(({ id }) => cleared.has(id) === areCleared)
          .map(({ piece }) => piece.book),
      )
    const [used, left] = [booksOf(false), booksOf(true)]
    const latest = Date.now() - BEGUN_FOR
    const besides = transaction.objectStore(BESIDES)
    for (const book of books.result) {
      const { id, begun, cutting } = book
      const isOver = begun === undefined ? left.has(id) : begun <= latest
      if (!used.has(id) && isOver) {
        deleteBook(transaction, id, isForGood)
      } else if (cutting?.pieces.some(({ score = '' }) => cleared.has(score))) {
        store.put(withoutCleared(book, cleared))
        const read: IDBRequest<Beside | undefined> = besides.get(bookId(id))
        read.onsuccess = () => {
          if (read.result) besides.put({ ...read.result, ...now() })
        }
      }
    }
  }
}

// A deleted score as the library's list has it.
type Deleted = Listed & { deleted: number }

const isDeleted = (listed: Listed): listed is Deleted =>
  listed.deleted !== undefined

// Clears those deleted scores that `isOver` picks, and all that is kept with
// them: their pages, their reports, what syncing has noted of them, their
// places in the lists, and what the browser keeps of how and when they were
// shown. Of one that a place has had, a note stays for as long as `isNoteOver`
// says. The books that no score is pages of go too, and those that were begun
// and never kept. It resolves with the ids of the scores it cleared.
async function clearThose(
  isOver: (stored: Deleted, noted: Noted | undefined) => boolean,
  isForGood: boolean,
): Promise<string[]> {
  const database = await library()
  const cleared = await new Promise<string[]>((resolve, reject) => {
    const transaction = database.transaction(
      [...STORES, LISTS, ...BOOK],
      'readwrite',
    )
    // The list says when each was deleted, so no score is read for it.
    const read: IDBRequest<Listed[]> = transaction
      .objectStore('listed')
      .getAll()
    const besides: IDBRequest<Beside[]> = transaction
      .objectStore(BESIDES)
      .getAll()
    const noted = transaction.objectStore('noted')
    const notes: IDBRequest<Noted[]> = noted.getAll()
    let ids: string[] = []
    notes.onsuccess = () => {
      for (const gone of goneAmong(notes.result, [
        ...read.result,
        ...besides.result,
      ])) {
        if (isNoteOver(gone) && !gone.drops) noted.delete(gone.id)
      }
      const notedOf = new Map(notes.result.map((one) => [one.id, one]))
      const over = read.result
        .filter(isDeleted)
        .filter((stored) => isOver(stored, notedOf.get(stored.id)))
      ids = over.map(({ id }) => id)
      clearBooks(transaction, new Set(ids), isForGood)
      if (over.length === 0) return
      for (const stored of over) {
        const { id } = stored
        for (const name of STORES) transaction.objectStore(name).delete(id)
        const gone = goneOf(stored, notedOf.get(id), isForGood)
        if (gone) noted.put(gone)
        clearBesides(transaction, scanId(id), isForGood)
      }
      const lists = transaction.objectStore(LISTS)
      const all: IDBRequest<ScoreList[]> = lists.getAll()
      const gone = new Set(ids)
      all.onsuccess = () => {
        for (const list of all.result) {
          const left = withoutGone(list, gone)
          if (!left) {
            lists.delete(list.id)
            keepOpen(list.id, false)
          } else if (left !== list) lists.put(left)
        }
      }
    }
    transaction.oncomplete = () => resolve(ids)
    transaction.onabort = () => reject(transaction.error)
  })
  for (const id of cleared) {
    keepHidden(id, false)
    keepPlace(id, undefined)
    forgetOpened(id)
  }
  clearDeletedLists(new Set(cleared))
  return cleared
}

// Clears the scores that were deleted too long ago to be put back, and those
// that another device deleted for good. One whose deletion a place is still to
// be told of stays whole until it has been: an edit made on another device may
// yet bring it back, with its pages and its places in the lists.
export async function clearDeleted(): Promise<void> {
  await clearThose(
    (stored, noted) =>
      (isPastUndo(stored.deleted) || noted?.isToBeCleared === true) &&
      !isToBeTold({ stored, noted }),
    false,
  )
}

// Clears deleted scores before their time, for good, here and on every device
// this one syncs with. One that was put back or saved since it was listed as
// `asked` has it stays, even where it is deleted again: what it holds now was
// not asked about.
export async function deleteForGood(asked: Listed[]): Promise<void> {
  const markOfAsked = new Map(asked.map((one) => [one.id, markOf(one)]))
  const cleared = await clearThose(
    (stored) => markOfAsked.get(stored.id) === markOf(stored),
    true,
  )
  // A copy the browser had no room for would bring its score back, now that
  // there is some.
  for (const id of cleared) dropCopyOf(id)
  tellOfChange()
}

export async function loadSource(id: string): Promise<Source | undefined> {
  const stored = await run<StoredSource | undefined>(
    'sources',
    'readonly',
    (store) => store.get(id),
  )
  return (
    stored && {
      ...stored,
      pages: stored.pages.map((page) =>
        page instanceof Blob
          ? page
          : new Blob([page.bytes], { type: page.type }),
      ),
    }
  )
}

async function storedSource(source: Source): Promise<StoredSource> {
  const pages = await Promise.all(
    source.pages.map(async (page): Promise<StoredPage> => ({
      type: page.type,
      bytes: await page.arrayBuffer(),
    })),
  )
  return { ...source, pages }
}

export async function saveSource(source: Source): Promise<void> {
  const stored = await storedSource(source)
  await writeSource(source.id, 'toSend', (store) => store.put(stored))
}

// Stores a scan that another device sent, which is no change to it.
export async function putFetchedSource(source: Source): Promise<void> {
  const stored = await storedSource(source)
  await run('sources', 'readwrite', (store) => store.put(stored))
}

export async function deleteSource(id: string): Promise<void> {
  await writeSource(id, undefined, (store) => store.delete(id))
}

// Changes the scan of a score, and has that synced: it is to be sent, or gone.
async function writeSource(
  id: string,
  scan: 'toSend' | undefined,
  write: (store: IDBObjectStore) => void,
): Promise<void> {
  const database = await library()
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(['sources', BESIDES], 'readwrite')
    write(transaction.objectStore('sources'))
    transaction.objectStore(BESIDES).put(besideOfScan(id, scan))
    transaction.commit()
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
  })
  tellOfChange()
}

export function loadReport(id: string): Promise<KeptReport | undefined> {
  return run<KeptReport | undefined>('reports', 'readonly', (store) =>
    store.get(id),
  )
}

export async function saveReport(report: KeptReport): Promise<void> {
  await run('reports', 'readwrite', (store) => store.put(report))
}

export function listLists(): Promise<ScoreList[]> {
  return run<ScoreList[]>(LISTS, 'readonly', (store) => store.getAll())
}

export function loadList(id: string): Promise<ScoreList | undefined> {
  return run<ScoreList | undefined>(LISTS, 'readonly', (store) => store.get(id))
}

// The ids of the books whose pages are here, to be cut or cut again.
export async function listBookIds(): Promise<string[]> {
  return (await run(BOOKS, 'readonly', (store) => store.getAllKeys())).map(
    String,
  )
}

// Stores a list, which makes the library worth keeping as a score does.
export async function saveList(list: ScoreList): Promise<void> {
  await run(LISTS, 'readwrite', (store) => store.put(list))
  // The list is stored whatever the browser answers.
  void askToKeep().catch(() => undefined)
}

// Changes a stored list in one transaction, so nothing another tab did to
// it between the read and the write is lost. It resolves with the list as
// it is then stored, or with nothing when the list is no longer there.
export async function changeList(
  id: string,
  change: (list: ScoreList) => ScoreList,
): Promise<ScoreList | undefined> {
  const database = await library()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(LISTS, 'readwrite')
    const store = transaction.objectStore(LISTS)
    const read: IDBRequest<ScoreList | undefined> = store.get(id)
    let changed: ScoreList | undefined
    read.onsuccess = () => {
      if (!read.result) return
      changed = change(read.result)
      store.put(changed)
      transaction.commit()
    }
    transaction.oncomplete = () => resolve(changed)
    transaction.onabort = () => reject(transaction.error)
  })
}

// Puts a score that was made of a piece of a book after it in the book. One
// made of any other score stands by itself.
export async function standBeside(piece: string, made: string): Promise<void> {
  for (const list of await listLists()) {
    if (withMade(list, piece, made) !== list) {
      await changeList(list.id, (now) => withMade(now, piece, made))
    }
  }
}

// Deletes a list, which can be put back as a score can. Its scores stay in the
// library.
export async function deleteList(id: string): Promise<void> {
  const list = await loadList(id)
  if (!list) return
  keepDeletedList(list)
  await run(LISTS, 'readwrite', (store) => store.delete(id))
}

// Puts a deleted list back as it was. Where its book was made one again since,
// that stays as it is.
export async function restoreList(list: ScoreList): Promise<void> {
  if (!(await loadList(list.id))) await saveList(list)
  forgetDeletedList(list.id)
}

export function listSoundfonts(): Promise<KeptSoundfont[]> {
  return run<KeptSoundfont[]>(SOUNDFONTS, 'readonly', (store) => store.getAll())
}

export function loadSoundfont(id: string): Promise<KeptSoundfont | undefined> {
  return run<KeptSoundfont | undefined>(SOUNDFONTS, 'readonly', (store) =>
    store.get(id),
  )
}

export async function saveSoundfont(soundfont: KeptSoundfont): Promise<void> {
  await run(SOUNDFONTS, 'readwrite', (store) => store.put(soundfont))
  // It is stored whatever the browser answers.
  void askToKeep().catch(() => undefined)
}

export async function deleteSoundfont(id: string): Promise<void> {
  await run(SOUNDFONTS, 'readwrite', (store) => store.delete(id))
}

// An id for a new score or a new list. `crypto.randomUUID` needs HTTPS, and
// Gakufu is also served over plain HTTP on a home network, so this is built
// from random bytes instead.
export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(
    '',
  )
}
