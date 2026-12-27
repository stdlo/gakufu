// The library: every score, kept in the browser's IndexedDB, and for a
// score recognized from pages, those pages.

import type { Score } from '@gakufu/core'
import type { Layout } from '@gakufu/omr-client'

export type Stored = {
  id: string
  title: string
  updated: number
  score: Score
}

// The pages a score was recognized from, under the score's id.
export type Source = {
  id: string
  pages: Blob[]
  layout: Layout
  // The recognized measures the owner has looked at and passed.
  checked: number[]
}

type StoreName = 'scores' | 'sources'

let opened: Promise<IDBDatabase> | undefined

function open(): Promise<IDBDatabase> {
  opened ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('gakufu', 2)
    request.onupgradeneeded = () => {
      const names = request.result.objectStoreNames
      for (const name of ['scores', 'sources']) {
        if (!names.contains(name)) {
          request.result.createObjectStore(name, { keyPath: 'id' })
        }
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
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

export async function saveScore(score: Score): Promise<void> {
  const stored: Stored = {
    id: score.id,
    title: score.title,
    updated: Date.now(),
    score,
  }
  await run('scores', 'readwrite', (store) => store.put(stored))
}

export async function deleteScore(id: string): Promise<void> {
  await run('scores', 'readwrite', (store) => store.delete(id))
  await deleteSource(id)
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
