// The library: every score, kept in the browser's IndexedDB, and for a
// score recognized from pages, those pages.

import {
  fromOlderVersion,
  SCHEMA_VERSION,
  type ImportReport,
  type Score,
  type VersionedScore,
} from '@gakufu/core'
import type { Layout } from '@gakufu/omr-client'
import { askToKeep } from './keeping.ts'
import { copiesLeft, keepCopy } from './leavingCopy.ts'
import { withUnsureOfPages } from './pages.ts'
import {
  deletedNow,
  isInStep,
  putBack,
  storedNew,
  type Entry,
  type Left,
  type Noted,
  type Stored,
} from './stored.ts'

export type { Stored }

// How long a deleted score can be put back: until the evening after the next,
// for whoever misses it at the same hour as they deleted it. Its pages, which
// are large, are not kept for longer.
const DELETED_FOR = 2 * 24 * 60 * 60 * 1000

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

// Each is kept under a score's id: the score, the pages it was read from,
// what its import left out, and what syncing with a place has noted of it.
const STORES = ['scores', 'sources', 'reports', 'noted'] as const
type StoreName = (typeof STORES)[number]

// Where, before the measures to check were marked in the score itself, the
// recognized measures were kept that the user had passed as right.
const CHECKED = 'checked'

// Marks, in every stored score that was read from pages, the measures the
// engine was unsure of and nobody had passed, which until now were worked
// out from the pages each time. The store of the passed ones then goes.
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
// it, so that a score read from the library is always of this version.
function bringScoresUp(upgrade: IDBTransaction): void {
  const scores = upgrade.objectStore('scores').openCursor()
  scores.onsuccess = () => {
    const cursor = scores.result
    if (!cursor) return
    const stored: Omit<Stored, 'score'> & { score: VersionedScore } =
      cursor.value
    if (stored.score.schemaVersion < SCHEMA_VERSION) {
      cursor.update({ ...stored, score: fromOlderVersion(stored.score) })
    }
    cursor.continue()
  }
}

// What is told when the user changes a score of the library, so that a
// place that keeps it can be told too.
const listeners = new Set<() => void>()

export function onLibraryChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function tellOfChange(): void {
  for (const listener of listeners) listener()
}

let opened: Promise<IDBDatabase> | undefined

function open(): Promise<IDBDatabase> {
  opened ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('gakufu', 5)
    request.onupgradeneeded = () => {
      const names = request.result.objectStoreNames
      for (const name of STORES) {
        if (!names.contains(name)) {
          request.result.createObjectStore(name, { keyPath: 'id' })
        }
      }
      const upgrade = request.transaction
      if (!upgrade) return
      // One after the other, since both rewrite the stored scores.
      if (names.contains(CHECKED)) {
        markUnsureOfPages(request.result, upgrade, () => bringScoresUp(upgrade))
      } else bringScoresUp(upgrade)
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

// The library, with every score in it that a page left a copy of as it went
// away. What is there is looked for before anything is waited for, so that a
// page that is going away does not come upon the copy it is about to make.
async function library(): Promise<IDBDatabase> {
  const copies = copiesLeft()
  const database = await open()
  if (copies.length === 0) return database
  await new Promise<void>((resolve) => {
    const transaction = database.transaction('scores', 'readwrite')
    for (const { stored } of copies) {
      // The page that left it may have been an older Gakufu's.
      const score = fromOlderVersion(stored.score)
      transaction.objectStore('scores').put({ ...stored, score })
    }
    transaction.commit()
    transaction.oncomplete = () => {
      for (const { drop } of copies) drop()
      resolve()
    }
    // Copies the browser refuses are left for the next time.
    transaction.onabort = () => resolve()
  })
  tellOfChange()
  return database
}

// Runs one request and resolves with its result once its transaction has
// completed, which is when a write is really stored. A request the browser
// refuses aborts its transaction, which then has the reason. The commit is
// asked for at once: left to itself it waits for the page to be told of the
// request's success, which a page that is going away never is, and the write
// is then dropped.
async function run<T>(
  name: StoreName,
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await library()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(name, mode)
    const request = action(transaction.objectStore(name))
    transaction.commit()
    transaction.oncomplete = () => resolve(request.result)
    transaction.onabort = () => reject(transaction.error)
  })
}

// Every score, those included that were deleted and can be put back.
export function listScores(): Promise<Stored[]> {
  return run<Stored[]>('scores', 'readonly', (store) => store.getAll())
}

// Every score with what syncing has noted of it, read at one moment.
export async function listEntries(): Promise<(Entry & { stored: Stored })[]> {
  const database = await library()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(['scores', 'noted'], 'readonly')
    const scores: IDBRequest<Stored[]> = transaction
      .objectStore('scores')
      .getAll()
    const notes: IDBRequest<Noted[]> = transaction.objectStore('noted').getAll()
    transaction.oncomplete = () => {
      const noted = new Map(notes.result.map((one) => [one.id, one]))
      resolve(
        scores.result.map((stored) => ({
          stored,
          noted: noted.get(stored.id),
        })),
      )
    }
    transaction.onabort = () => reject(transaction.error)
  })
}

// One score's record with what syncing has noted of it, read at one moment.
export async function loadEntry(id: string): Promise<Entry> {
  const database = await library()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(['scores', 'noted'], 'readonly')
    const stored: IDBRequest<Stored | undefined> = transaction
      .objectStore('scores')
      .get(id)
    const noted: IDBRequest<Noted | undefined> = transaction
      .objectStore('noted')
      .get(id)
    transaction.oncomplete = () =>
      resolve({ stored: stored.result, noted: noted.result })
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

// Stores a score and asks nothing, as for the samples of a first visit. One
// that was deleted while it was open in another tab is in the library again.
// It is one write that reads nothing, with or without a place: a page that
// is going away gets no second step.
export async function storeScore(score: Score): Promise<void> {
  await run('scores', 'readwrite', (store) => store.put(storedNew(score)))
}

// Stores a score the library lacks, as a sample score that is asked for
// again, and leaves one that is there as it is. One that was deleted and can
// still be put back is put back as it is stored. The library is read and
// written in one transaction, so another tab can't store the score in between.
export async function storeLacking(score: Score): Promise<void> {
  const database = await library()
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction('scores', 'readwrite')
    const store = transaction.objectStore('scores')
    const read: IDBRequest<Stored | undefined> = store.get(score.id)
    read.onsuccess = () => {
      if (!read.result) store.add(storedNew(score))
      else if (read.result.deleted !== undefined) {
        store.put(putBack(read.result))
      }
    }
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
  })
  tellOfChange()
}

// Stores the record of a score of the user's own, which makes the library
// worth keeping.
async function saveRecord(record: Stored): Promise<void> {
  await run('scores', 'readwrite', (store) => store.put(record))
  tellOfChange()
  // The score is stored whatever the browser answers.
  void askToKeep().catch(() => undefined)
}

export function saveScore(score: Score): Promise<void> {
  return saveRecord(storedNew(score))
}

// Saves the open score for the last time, as it is left or its page goes
// away. A copy of the same record is there until it is stored, since the
// page may be gone before that.
export async function saveLeaving(score: Score): Promise<void> {
  const record = storedNew(score)
  const saved = saveRecord(record)
  const dropCopy = keepCopy(record)
  await saved
  dropCopy()
}

// What tells one score of the library from another.
export type Named = Pick<Stored, 'id' | 'title' | 'deleted'>

// The library's own score that one from a link seems to be: the one with its
// id, or else with its title.
function likeOf(library: Named[], score: Score): Named | undefined {
  const there = library.filter(({ deleted }) => deleted === undefined)
  return (
    there.find(({ id }) => id === score.id) ??
    there.find(({ title }) => title === score.title)
  )
}

export async function findLike(score: Score): Promise<Named | undefined> {
  return likeOf(await listScores(), score)
}

// Stores a score from a link, and resolves with the id it is kept as. That is
// its own unless a score here has it, a deleted one included, so that nothing
// of the library is ever replaced. `known` is the score like it that whoever
// keeps it has been told of. When another is found, it resolves with that and
// stores nothing. The library is read and written in one transaction, so
// another tab can't add the same score in between.
export async function keepScore(
  score: Score,
  known: string | undefined,
): Promise<{ keptAs?: string; found?: Named }> {
  const database = await library()
  const kept = await new Promise<{ keptAs?: string; found?: Named }>(
    (resolve, reject) => {
      const transaction = database.transaction('scores', 'readwrite')
      const store = transaction.objectStore('scores')
      const read: IDBRequest<Stored[]> = store.getAll()
      let result = {}
      read.onsuccess = () => {
        const found = likeOf(read.result, score)
        if (found && found.id !== known) {
          result = { found }
          return
        }
        const isTaken = read.result.some(({ id }) => id === score.id)
        const id = isTaken ? newId() : score.id
        store.add(storedNew({ ...score, id }))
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
    const transaction = database.transaction('scores', 'readwrite')
    const store = transaction.objectStore('scores')
    const read: IDBRequest<Stored | undefined> = store.get(id)
    let isChanged = false
    read.onsuccess = () => {
      if (!read.result) return
      try {
        const changed = change(read.result)
        if (!changed) return
        store.put(changed)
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
// transaction. `change` is given the two as they are, and gives those it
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
    const transaction = database.transaction(['scores', 'noted'], 'readwrite')
    const scores = transaction.objectStore('scores')
    const notes = transaction.objectStore('noted')
    const stored: IDBRequest<Stored | undefined> = scores.get(id)
    const noted: IDBRequest<Noted | undefined> = notes.get(id)
    let isWritten = false
    noted.onsuccess = () => {
      try {
        const left = change({ stored: stored.result, noted: noted.result })
        if (!left) return
        if (left.stored) scores.put(left.stored)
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
// place any longer.
export async function forgetNoted(): Promise<void> {
  await run('noted', 'readwrite', (store) => store.clear())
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

// Takes a score out of the library. It is kept with its pages, to be put
// back, until `clearDeleted` finds it was deleted long enough ago.
export async function deleteScore(id: string): Promise<void> {
  await changeStored(id, deletedNow)
  tellOfChange()
}

// Puts a deleted score back as it is stored, which is how another tab may
// have saved it since. It resolves with whether it was still there.
export async function restoreScore(id: string): Promise<boolean> {
  const isThere = await changeStored(id, putBack)
  tellOfChange()
  return isThere
}

// Clears the scores that were deleted too long ago to be put back, and all
// that is kept with them. One whose deletion a place is still to be told of
// stays until it has been.
export async function clearDeleted(): Promise<void> {
  const database = await library()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORES, 'readwrite')
    const scores: IDBRequest<Stored[]> = transaction
      .objectStore('scores')
      .getAll()
    const notes: IDBRequest<Noted[]> = transaction.objectStore('noted').getAll()
    notes.onsuccess = () => {
      const latest = Date.now() - DELETED_FOR
      const noted = new Map(notes.result.map((one) => [one.id, one]))
      for (const stored of scores.result) {
        const { id, deleted } = stored
        if (deleted === undefined || deleted > latest) continue
        const told = noted.get(id)
        const isToBeTold =
          told?.rev !== undefined && !isInStep({ stored, noted: told })
        if (isToBeTold) continue
        for (const name of STORES) transaction.objectStore(name).delete(id)
      }
    }
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
  })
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

export async function saveSource(source: Source): Promise<void> {
  const pages = await Promise.all(
    source.pages.map(async (page): Promise<StoredPage> => ({
      type: page.type,
      bytes: await page.arrayBuffer(),
    })),
  )
  const stored: StoredSource = { ...source, pages }
  await run('sources', 'readwrite', (store) => store.put(stored))
}

export async function deleteSource(id: string): Promise<void> {
  await run('sources', 'readwrite', (store) => store.delete(id))
}

export function loadReport(id: string): Promise<KeptReport | undefined> {
  return run<KeptReport | undefined>('reports', 'readonly', (store) =>
    store.get(id),
  )
}

export async function saveReport(report: KeptReport): Promise<void> {
  await run('reports', 'readwrite', (store) => store.put(report))
}

// An id for a new score. `crypto.randomUUID` needs HTTPS, and Gakufu is
// also served over plain HTTP on a home network, so this is built from
// random bytes instead.
export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(
    '',
  )
}
