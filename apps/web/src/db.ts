// The library: every score, kept in the browser's IndexedDB with a list of
// them all, for a score recognized from pages, those pages, and the lists
// the user puts scores in.

import {
  fromOlderVersion,
  SCHEMA_VERSION,
  type ImportReport,
  type Instrument,
  type Score,
  type VersionedScore,
} from '@gakufu/core'
import type { Layout } from '@gakufu/omr-client'
import { askToKeep } from './keeping.ts'
import { withoutScore, type ScoreList } from './lists.ts'
import { withUnsureOfPages } from './pages.ts'

export type Stored = {
  id: string
  title: string
  updated: number
  score: Score
  // When it was deleted, for one that can still be put back.
  deleted?: number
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
  // When it was deleted, for one that can still be put back.
  deleted?: number
}

export function listingOf({
  id,
  title,
  updated,
  score,
  deleted,
}: Stored): Listed {
  return {
    id,
    title,
    updated,
    instruments: score.parts.map((part) => part.instrument),
    measures: score.measures.length,
    ...(deleted === undefined ? {} : { deleted }),
  }
}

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

// What is kept under a score's id: the score, what the library shows of it,
// its pages, and its import's report.
const STORES = ['scores', 'listed', 'sources', 'reports'] as const
// The lists the user makes, each under an id of its own.
const LISTS = 'lists'
type StoreName = (typeof STORES)[number] | typeof LISTS

// Where, before the measures to check were marked in the score itself, the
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

// The version of the library's database. Version 2 kept the scores, their
// pages, and the measures passed as right in a store of their own. Version 3
// kept what an import left out and marked the measures to check in the
// scores, and version 4 the scores with their held syllables. Test builds
// had a version 3 and a version 4 of their own with the list of scores.
// Version 5 kept all of that, version 6 the lists that scores are put in, and
// version 7 the scores with grace notes and the other marks that came with
// them. A new version of the score needs one of the library too, since its
// scores are brought up to it only here.
const VERSION = 7

// Brings a library of any earlier version to this one and loses nothing of
// it: the pages and the reports stay as they are stored.
function upgrade(database: IDBDatabase, transaction: IDBTransaction): void {
  const names = database.objectStoreNames
  for (const name of [...STORES, LISTS]) {
    if (!names.contains(name)) {
      database.createObjectStore(name, { keyPath: 'id' })
    }
  }
  // One after the other, since both rewrite the stored scores.
  const bringUp = () => bringScoresUp(transaction)
  if (names.contains(CHECKED)) markUnsureOfPages(database, transaction, bringUp)
  else bringUp()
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
  const database = await open()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(name, mode)
    const request = action(transaction.objectStore(name))
    transaction.commit()
    transaction.oncomplete = () => resolve(request.result)
    transaction.onabort = () => reject(transaction.error)
  })
}

// What the library shows of every score, those included that were deleted
// and can be put back.
export function listScores(): Promise<Listed[]> {
  return run<Listed[]>('listed', 'readonly', (store) => store.getAll())
}

// A score, unless it is deleted.
export async function loadScore(id: string): Promise<Stored | undefined> {
  const stored = await run<Stored | undefined>('scores', 'readonly', (store) =>
    store.get(id),
  )
  return stored?.deleted === undefined ? stored : undefined
}

function storedNow(score: Score): Stored {
  return { id: score.id, title: score.title, updated: Date.now(), score }
}

// Starts a change to the scores and to the library's list of them. The two
// are written in one transaction, so the list never says other than what
// is stored. `put` is the last of the change, and commits it for the reason
// that `run` does.
function writing(database: IDBDatabase): {
  transaction: IDBTransaction
  scores: IDBObjectStore
  listed: IDBObjectStore
  put: (stored: Stored) => void
} {
  const transaction = database.transaction(['scores', 'listed'], 'readwrite')
  const scores = transaction.objectStore('scores')
  const listed = transaction.objectStore('listed')
  return {
    transaction,
    scores,
    listed,
    put: (stored) => {
      scores.put(stored)
      listed.put(listingOf(stored))
      transaction.commit()
    },
  }
}

// Stores a score and asks nothing, as for the samples of a first visit. One
// that was deleted while it was open in another tab is in the library again.
export async function storeScore(score: Score): Promise<void> {
  const database = await open()
  return new Promise((resolve, reject) => {
    const { transaction, put } = writing(database)
    put(storedNow(score))
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
  })
}

// Stores a score the library lacks, as a sample score that is asked for
// again, and leaves one that is there as it is. One that was deleted and can
// still be put back is put back as it is stored. The library is read and
// written in one transaction, so another tab can't store the score in between.
export async function storeLacking(score: Score): Promise<void> {
  const database = await open()
  return new Promise((resolve, reject) => {
    const { transaction, scores, put } = writing(database)
    const read: IDBRequest<Stored | undefined> = scores.get(score.id)
    read.onsuccess = () => {
      if (!read.result) {
        put(storedNow(score))
        return
      }
      const { deleted, ...stored } = read.result
      if (deleted !== undefined) put(stored)
    }
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
  })
}

// Stores a score of the user's own, which makes the library worth keeping.
export async function saveScore(score: Score): Promise<void> {
  await storeScore(score)
  // The score is stored whatever the browser answers.
  void askToKeep().catch(() => undefined)
}

// Stores a copy of a score of the user's own, with the pages and the import's
// report that are kept beside the one it is of. All of it is written in one
// transaction, so a copy that doesn't fit in the browser's storage leaves
// nothing behind.
export async function saveCopyOf(id: string, copy: Score): Promise<void> {
  const database = await open()
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORES, 'readwrite')
    const stored = storedNow(copy)
    transaction.objectStore('scores').put(stored)
    transaction.objectStore('listed').put(listingOf(stored))
    for (const name of ['sources', 'reports'] as const) {
      const store = transaction.objectStore(name)
      const read: IDBRequest<StoredSource | KeptReport | undefined> =
        store.get(id)
      read.onsuccess = () => {
        if (read.result) store.put({ ...read.result, id: copy.id })
      }
    }
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
  })
  // The score is stored whatever the browser answers.
  void askToKeep().catch(() => undefined)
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
  const database = await open()
  const kept = await new Promise<{ keptAs?: string; found?: Named }>(
    (resolve, reject) => {
      const { transaction, scores, listed } = writing(database)
      // The list names every score, so none is read to look for one like it.
      const read: IDBRequest<Listed[]> = listed.getAll()
      let result = {}
      read.onsuccess = () => {
        const found = likeOf(read.result, score)
        if (found && found.id !== known) {
          result = { found }
          return
        }
        const isTaken = read.result.some(({ id }) => id === score.id)
        const id = isTaken ? newId() : score.id
        const stored = storedNow({ ...score, id })
        // Added, and never put in the place of another, whatever the list
        // says.
        scores.add(stored)
        listed.put(listingOf(stored))
        transaction.commit()
        result = { keptAs: id }
      }
      transaction.oncomplete = () => resolve(result)
      transaction.onabort = () => reject(transaction.error)
    },
  )
  // The score is stored whatever the browser answers.
  if (kept.keptAs) void askToKeep().catch(() => undefined)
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
  const database = await open()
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
    return { id, title: after.title, updated: Date.now(), score: after }
  })
  return made
}

// Takes a score out of the library. It is kept with its pages, to be put
// back, until `clearDeleted` finds it was deleted long enough ago.
export async function deleteScore(id: string): Promise<void> {
  await changeStored(id, (stored) => ({ ...stored, deleted: Date.now() }))
}

// Puts a deleted score back as it is stored, which is how another tab may
// have saved it since. It resolves with whether it was still there.
export function restoreScore(id: string): Promise<boolean> {
  return changeStored(id, ({ deleted: _, ...stored }) => stored)
}

// Clears the scores that were deleted too long ago to be put back, and all
// that is kept with them: their pages, their reports, and their places in
// the lists.
export async function clearDeleted(): Promise<void> {
  const database = await open()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction([...STORES, LISTS], 'readwrite')
    // The list says when each was deleted, so no score is read for it.
    const read: IDBRequest<Listed[]> = transaction
      .objectStore('listed')
      .getAll()
    read.onsuccess = () => {
      const latest = Date.now() - DELETED_FOR
      const cleared = read.result
        .filter(({ deleted }) => deleted !== undefined && deleted <= latest)
        .map(({ id }) => id)
      if (cleared.length === 0) return
      for (const id of cleared) {
        for (const name of STORES) transaction.objectStore(name).delete(id)
      }
      const lists = transaction.objectStore(LISTS)
      const all: IDBRequest<ScoreList[]> = lists.getAll()
      all.onsuccess = () => {
        for (const list of all.result) {
          const left = cleared.reduce(
            (kept, id) => withoutScore(kept, id),
            list,
          )
          if (left.scores.length < list.scores.length) lists.put(left)
        }
        transaction.commit()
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

export function listLists(): Promise<ScoreList[]> {
  return run<ScoreList[]>(LISTS, 'readonly', (store) => store.getAll())
}

export function loadList(id: string): Promise<ScoreList | undefined> {
  return run<ScoreList | undefined>(LISTS, 'readonly', (store) => store.get(id))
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
  const database = await open()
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

// Deletes a list. Its scores stay in the library.
export async function deleteList(id: string): Promise<void> {
  await run(LISTS, 'readwrite', (store) => store.delete(id))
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
