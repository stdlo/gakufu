// The library: every score, kept in the browser's IndexedDB, and for a
// score recognized from pages, those pages.

import type { ImportReport, Score } from '@gakufu/core'
import type { Layout } from '@gakufu/omr-client'
import { askToKeep } from './keeping.ts'
import { withUnsureOfPages } from './pages.ts'

export type Stored = {
  id: string
  title: string
  updated: number
  score: Score
  // When it was deleted, for one that can still be put back.
  deleted?: number
  // The revision a place has that this was last in step with, for a score
  // that a place has kept.
  rev?: number
  // Whether it has changed since, so that the place is still to be told.
  changed?: boolean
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

const STORES = ['scores', 'sources', 'reports'] as const
type StoreName = (typeof STORES)[number]

// Where, before the measures to check were marked in the score itself, the
// recognized measures were kept that the owner had passed as right.
const CHECKED = 'checked'

// Marks, in every stored score that was read from pages, the measures the
// engine was unsure of and nobody had passed, which until now were worked
// out from the pages each time. The store of the passed ones then goes.
function markUnsureOfPages(
  database: IDBDatabase,
  upgrade: IDBTransaction,
): void {
  const scores = upgrade.objectStore('scores')
  const checked = upgrade.objectStore(CHECKED)
  // One at a time, since each holds the images of its pages.
  const sources = upgrade.objectStore('sources').openCursor()
  sources.onsuccess = () => {
    const cursor = sources.result
    if (!cursor) {
      database.deleteObjectStore(CHECKED)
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

let opened: Promise<IDBDatabase> | undefined

function open(): Promise<IDBDatabase> {
  opened ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('gakufu', 3)
    request.onupgradeneeded = () => {
      const names = request.result.objectStoreNames
      for (const name of STORES) {
        if (!names.contains(name)) {
          request.result.createObjectStore(name, { keyPath: 'id' })
        }
      }
      if (names.contains(CHECKED) && request.transaction) {
        markUnsureOfPages(request.result, request.transaction)
      }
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
// refuses aborts its transaction, which then has the reason.
async function run<T>(
  name: StoreName,
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await open()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(name, mode)
    const request = action(transaction.objectStore(name))
    transaction.oncomplete = () => resolve(request.result)
    transaction.onabort = () => reject(transaction.error)
  })
}

// Every score, those included that were deleted and can be put back.
export function listScores(): Promise<Stored[]> {
  return run<Stored[]>('scores', 'readonly', (store) => store.getAll())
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

// What a record that is written again says of the place: one a place has
// kept has changed since.
function sinceKept({ rev }: Stored): Pick<Stored, 'rev' | 'changed'> {
  return rev === undefined ? {} : { rev, changed: true }
}

// Stores a score and asks nothing, as for the samples of a first visit. One
// that was deleted while it was open in another tab is in the library again.
export async function storeScore(score: Score): Promise<void> {
  await writeStored(score.id, (stored) => ({
    ...storedNow(score),
    ...(stored && sinceKept(stored)),
  }))
}

// Stores a score the library lacks, as a sample score that is asked for
// again, and leaves one that is there as it is. One that was deleted and can
// still be put back is put back as it is stored. The library is read and
// written in one transaction, so another tab can't store the score in between.
export async function storeLacking(score: Score): Promise<void> {
  const database = await open()
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction('scores', 'readwrite')
    const store = transaction.objectStore('scores')
    const read: IDBRequest<Stored | undefined> = store.get(score.id)
    read.onsuccess = () => {
      if (!read.result) {
        store.add(storedNow(score))
        return
      }
      const { deleted, ...stored } = read.result
      if (deleted !== undefined) store.put({ ...stored, ...sinceKept(stored) })
    }
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
  })
  tellOfChange()
}

// Stores a score of the user's own, which makes the library worth keeping.
export async function saveScore(score: Score): Promise<void> {
  await storeScore(score)
  tellOfChange()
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
        store.add(storedNow({ ...score, id }))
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

// Changes a stored record, or stores one where there is none, in one
// transaction, so nothing another tab saved between the read and the write
// is lost. It resolves with whether a record was written: `change` gives
// none to leave things as they are. When `change` throws, they are left too
// and the error passed on.
export async function writeStored(
  id: string,
  change: (stored: Stored | undefined) => Stored | undefined,
): Promise<boolean> {
  const database = await open()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction('scores', 'readwrite')
    const store = transaction.objectStore('scores')
    const read: IDBRequest<Stored | undefined> = store.get(id)
    let isChanged = false
    read.onsuccess = () => {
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

// Changes a record that is stored, and leaves alone one that is not.
function changeStored(
  id: string,
  change: (stored: Stored) => Stored | undefined,
): Promise<boolean> {
  return writeStored(id, (stored) => stored && change(stored))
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
    return { ...storedNow(after), ...sinceKept(stored) }
  })
  if (made) tellOfChange()
  return made
}

// Takes a score out of the library. It is kept with its pages, to be put
// back, until `clearDeleted` finds it was deleted long enough ago.
export async function deleteScore(id: string): Promise<void> {
  await changeStored(id, (stored) => ({
    ...stored,
    ...sinceKept(stored),
    deleted: Date.now(),
  }))
  tellOfChange()
}

// Puts a deleted score back as it is stored, which is how another tab may
// have saved it since. It resolves with whether it was still there.
export async function restoreScore(id: string): Promise<boolean> {
  const isThere = await changeStored(id, ({ deleted: _, ...stored }) => ({
    ...stored,
    ...sinceKept(stored),
  }))
  tellOfChange()
  return isThere
}

// Clears the scores that were deleted too long ago to be put back, and all
// that is kept with them. One whose deletion a place is still to be told of
// stays until it has been.
export async function clearDeleted(): Promise<void> {
  const database = await open()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORES, 'readwrite')
    const read: IDBRequest<Stored[]> = transaction
      .objectStore('scores')
      .getAll()
    read.onsuccess = () => {
      const latest = Date.now() - DELETED_FOR
      for (const { id, deleted, changed } of read.result) {
        if (deleted === undefined || deleted > latest || changed) continue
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
