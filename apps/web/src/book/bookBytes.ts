// The bytes of a book's pages, in a store of the library's database: the PDF
// or the photos it came as, and the cleaned picture of each page. The worker
// that draws the pages reads and writes them by itself, so that the page never
// holds them.

export const BOOK_BYTES = 'bookBytes'

// A PDF is stored in pieces of this size, so that opening a page of a long one
// reads no more of it than that page needs.
export const PDF_PIECE = 1024 * 1024

// What is stored under a book's id, a kind, and a number: a piece of its PDF,
// counted from 0, or by the number of its page a photo or a cleaned picture.
// They are bytes and no Blob, which Safari stores none of for a private window.
export type Kind = 'pdf' | 'photo' | 'cleaned'
type Stored = { type: string; bytes: ArrayBuffer }

// Every key of what is stored under one book's id, its bytes and its marks.
export function keysOf(book: string): IDBKeyRange {
  return IDBKeyRange.bound([book], [book, []])
}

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

async function run<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await open()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(BOOK_BYTES, mode)
    const request = action(transaction.objectStore(BOOK_BYTES))
    transaction.commit()
    transaction.oncomplete = () => resolve(request.result)
    transaction.onabort = () => reject(transaction.error)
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

export async function loadBytes(
  book: string,
  kind: Kind,
  number: number,
): Promise<Blob> {
  const stored = await run<Stored | undefined>('readonly', (store) =>
    store.get([book, kind, number]),
  )
  if (!stored) throw new Error(`The book has no ${kind} ${number}`)
  return new Blob([stored.bytes], { type: stored.type })
}
