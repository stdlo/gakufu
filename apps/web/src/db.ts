// The library: every score, kept in the browser's IndexedDB.

import type { Score } from '@gakufu/core'

export type Stored = {
  id: string
  title: string
  updated: number
  score: Score
}

const STORE = 'scores'

let opened: Promise<IDBDatabase> | undefined

function open(): Promise<IDBDatabase> {
  opened ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('gakufu', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE, { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  return opened
}

async function run<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await open()
  return new Promise((resolve, reject) => {
    const request = action(database.transaction(STORE, mode).objectStore(STORE))
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export function listScores(): Promise<Stored[]> {
  return run<Stored[]>('readonly', (store) => store.getAll())
}

export function loadScore(id: string): Promise<Stored | undefined> {
  return run<Stored | undefined>('readonly', (store) => store.get(id))
}

export async function saveScore(score: Score): Promise<void> {
  const stored: Stored = {
    id: score.id,
    title: score.title,
    updated: Date.now(),
    score,
  }
  await run('readwrite', (store) => store.put(stored))
}

export async function deleteScore(id: string): Promise<void> {
  await run('readwrite', (store) => store.delete(id))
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
