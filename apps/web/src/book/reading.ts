// Reading and writing several records of the library in one step.

import { library } from '../db.ts'

// Does `work` in one transaction, and resolves once what it wrote is stored.
export async function inTransaction<T>(
  stores: string[],
  mode: IDBTransactionMode,
  work: (transaction: IDBTransaction) => Promise<T>,
): Promise<T> {
  const database = await library()
  const transaction = database.transaction(stores, mode)
  const stored = new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
  })
  const done = work(transaction).catch((error: unknown) => {
    // It may be over already, by what went wrong.
    if (transaction.error === null) transaction.abort()
    throw error
  })
  const [made] = await Promise.all([done, stored])
  return made
}

// One record of a store, for use inside such a step, in which nothing else may
// be waited for: a transaction is over once it has no request.
export function read<T>(
  transaction: IDBTransaction,
  store: string,
  key: IDBValidKey,
): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const request: IDBRequest<T | undefined> = transaction
      .objectStore(store)
      .get(key)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

// All records of a store, for use as `read` is.
export function readAll<T>(
  transaction: IDBTransaction,
  store: string,
): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const request: IDBRequest<T[]> = transaction.objectStore(store).getAll()
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
