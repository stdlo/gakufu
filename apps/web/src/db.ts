// The library: every score, kept in the browser's IndexedDB, and for a
// score recognized from pages, those pages.

import type { Score } from '@gakufu/core'
import type { Layout } from '@gakufu/omr-client'
import { askToKeep } from './keeping.ts'

export type Stored = {
  id: string
  title: string
  updated: number
  score: Score
}

// The pages a score was recognized from, under the score's id.
export type Source = { id: string; pages: Blob[]; layout: Layout }

// The recognized measures of a score the owner has looked at and passed.
// They are kept apart from the pages, which are large and never change.
type Checked = { id: string; measures: number[] }

const STORES = ['scores', 'sources', 'checked'] as const
type StoreName = (typeof STORES)[number]

let opened: Promise<IDBDatabase> | undefined

function open(): Promise<IDBDatabase> {
  opened ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('gakufu', 2)
    request.onupgradeneeded = () => {
      const names = request.result.objectStoreNames
      for (const name of STORES) {
        if (!names.contains(name)) {
          request.result.createObjectStore(name, { keyPath: 'id' })
        }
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
          'Gakufu is open in another tab from before an update. ' +
            'Close or reload that tab, then reload this one.',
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
// completed, which is when a write is really stored.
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
    transaction.onerror = () => reject(transaction.error)
    transaction.onabort = () => reject(transaction.error)
  })
}

export function listScores(): Promise<Stored[]> {
  return run<Stored[]>('scores', 'readonly', (store) => store.getAll())
}

export function loadScore(id: string): Promise<Stored | undefined> {
  return run<Stored | undefined>('scores', 'readonly', (store) => store.get(id))
}

// Stores a score and asks nothing, as for the samples of a first visit.
export async function storeScore(score: Score): Promise<void> {
  const stored: Stored = {
    id: score.id,
    title: score.title,
    updated: Date.now(),
    score,
  }
  await run('scores', 'readwrite', (store) => store.put(stored))
}

// Stores a score of the user's own, which makes the library worth keeping.
export async function saveScore(score: Score): Promise<void> {
  await storeScore(score)
  // The score is stored whatever the browser answers.
  void askToKeep().catch(() => undefined)
}

// What a stored score was and what it was changed to.
export type Change = { before: Score; after: Score }

// Changes a stored score in one transaction, so nothing another tab
// saved between the read and the write is lost. It resolves with the
// change, or with undefined when the score is no longer there. When
// `change` throws, the score is left as it was and the error passed on.
export async function changeScore(
  id: string,
  change: (score: Score) => Score,
): Promise<Change | undefined> {
  const database = await open()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction('scores', 'readwrite')
    const store = transaction.objectStore('scores')
    const read: IDBRequest<Stored | undefined> = store.get(id)
    let made: Change | undefined
    read.onsuccess = () => {
      const before = read.result?.score
      if (!before) return
      try {
        const after = change(before)
        const stored: Stored = {
          id,
          title: after.title,
          updated: Date.now(),
          score: after,
        }
        store.put(stored)
        made = { before, after }
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)))
        transaction.abort()
      }
    }
    transaction.oncomplete = () => resolve(made)
    transaction.onerror = () => reject(transaction.error)
    transaction.onabort = () => reject(transaction.error)
  })
}

// Everything the library held of a score that was deleted.
export type Deleted = { stored: Stored; source?: Source; checked: number[] }

// Deletes a score with its pages, and resolves with all it was, or with
// undefined when it was no longer there.
export async function deleteScore(id: string): Promise<Deleted | undefined> {
  const stored = await loadScore(id)
  if (!stored) return undefined
  const source = await loadSource(id)
  const checked = await loadChecked(id)
  await run('scores', 'readwrite', (store) => store.delete(id))
  await deleteSource(id)
  return { stored, source, checked }
}

// Puts a deleted score back as it was, its date with it.
export async function restoreScore(deleted: Deleted): Promise<void> {
  const { stored, source, checked } = deleted
  if (source) await saveSource(source)
  if (checked.length > 0) await saveChecked(stored.id, checked)
  await run('scores', 'readwrite', (store) => store.put(stored))
}

export function loadSource(id: string): Promise<Source | undefined> {
  return run<Source | undefined>('sources', 'readonly', (store) =>
    store.get(id),
  )
}

export async function saveSource(source: Source): Promise<void> {
  await run('sources', 'readwrite', (store) => store.put(source))
}

export async function deleteSource(id: string): Promise<void> {
  await run('sources', 'readwrite', (store) => store.delete(id))
  await run('checked', 'readwrite', (store) => store.delete(id))
}

export async function loadChecked(id: string): Promise<number[]> {
  const checked = await run<Checked | undefined>(
    'checked',
    'readonly',
    (store) => store.get(id),
  )
  return checked?.measures ?? []
}

export async function saveChecked(
  id: string,
  measures: number[],
): Promise<void> {
  const checked: Checked = { id, measures }
  await run('checked', 'readwrite', (store) => store.put(checked))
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
