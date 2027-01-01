// The bytes of a book's pages, in a store of the library's database: the PDF
// or the photos it came as, and the cleaned picture of each page. The worker
// that draws the pages reads and writes them by itself, so that the page never
// holds them.

import { BOOK_BYTES, keysOf } from './bookKeys.ts'

// A PDF is stored in pieces of this size, so that opening a page of a long one
// reads no more of it than that page needs.
export const PDF_PIECE = 1024 * 1024

// What is stored under a book's id, a kind, and a number: a piece of its PDF,
// counted from 0, or by the number of its page a photo, a cleaned picture, or
// on a device that has not the PDF a picture of the page as it came.
// They are bytes and no Blob, which Safari stores none of for a private window.
export type Kind = 'pdf' | 'photo' | 'cleaned' | 'picture'
type Stored = { type: string; bytes: ArrayBuffer }

let opened: Promise<IDBDatabase> | undefined

// The library's database as the page has it open. Only the page makes it, and
// brings it to a new version.
function open(): Promise<IDBDatabase> {
  opened ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('gakufu')
    request.onsuccess = () => {
      const database = request.result
      database.onversionchange = () => {
        opened = undefined
        database.close()
      }
      resolve(database)
    }
    request.onerror = () => reject(request.error)
  })
  return opened
}

// Runs one request as `run` of the library does: only a write's commit is asked
// for, since a read that is committed may complete before it has its result.
async function run<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await open()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(BOOK_BYTES, mode)
    const request = action(transaction.objectStore(BOOK_BYTES))
    if (mode === 'readwrite') transaction.commit()
    transaction.oncomplete = () => resolve(request.result)
    transaction.onabort = () => reject(transaction.error)
  })
}

// What is stored of a book, as the kind and the number of each.
export async function keysHere(
  book: string,
): Promise<{ kind: string; number: number }[]> {
  const keys = await run('readonly', (store) => store.getAllKeys(keysOf(book)))
  return keys.flatMap((key) => {
    const [, kind, number] = Array.isArray(key) ? key : []
    return typeof kind === 'string' && typeof number === 'number'
      ? [{ kind, number }]
      : []
  })
}

export async function saveBytes(
  book: string,
  kind: Kind,
  number: number,
  stored: Stored,
): Promise<void> {
  await run('readwrite', (store) => store.put(stored, [book, kind, number]))
}

// What is stored so, or nothing on a device that has not that of the book.
export async function loadBytes(
  book: string,
  kind: Kind,
  number: number,
): Promise<Blob | undefined> {
  const stored = await run<Stored | undefined>('readonly', (store) =>
    store.get([book, kind, number]),
  )
  return stored && new Blob([stored.bytes], { type: stored.type })
}
