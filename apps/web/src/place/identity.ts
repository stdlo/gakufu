// What this browser keeps of the person and their place: the secret, which
// adds another device and shows the 24 words, the two keys made from it, and
// how far syncing has come. It is in a database of its own, made only once a
// place is chosen. Whoever can read that database has the secret, so nothing
// else holds it: no log, no message, no address, and no request.

export type Kept = {
  address: string
  // The public half of the signing key.
  key: string
  signing: CryptoKey
  sealing: CryptoKey
  // Missing where an earlier Gakufu kept the keys alone, until the words
  // are typed again: nothing reads it out of them.
  secret?: Uint8Array<ArrayBuffer>
  // The place's change number that the library is in step with, and the
  // id of the store that number is of, once the place has been asked.
  since: number
  store: string | undefined
  // Kept by an earlier Gakufu, where a passkey could stand for the words:
  // the person may not have those yet.
  hasPasskey?: boolean
}

const STORE = 'identity'
const ONLY = 'only'

// What each version of the database added to the one before, in order: the
// database's version is how many of these it has had.
const UPGRADES: ((database: IDBDatabase) => void)[] = [
  (database) => database.createObjectStore(STORE),
]

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('gakufu-place', UPGRADES.length)
    request.onupgradeneeded = ({ oldVersion }) => {
      for (const upgrade of UPGRADES.slice(oldVersion)) upgrade(request.result)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

// Runs `action` in one transaction, and resolves with what it read once
// the transaction is complete.
async function run<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await open()
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE, mode)
      const request = action(transaction.objectStore(STORE))
      transaction.oncomplete = () => resolve(request.result)
      transaction.onabort = () => reject(transaction.error)
    })
  } finally {
    database.close()
  }
}

export function loadKept(): Promise<Kept | undefined> {
  return run<Kept | undefined>('readonly', (store) => store.get(ONLY))
}

export async function saveKept(kept: Kept): Promise<void> {
  await run('readwrite', (store) => store.put(kept, ONLY))
}

// Changes what is kept of the place at `address`, in one transaction, so
// that what another tab changed is not lost. Nothing is changed once that
// place has been left.
export async function changeKept(
  address: string,
  changed: Partial<Kept>,
): Promise<void> {
  await run('readwrite', (store) => {
    const read: IDBRequest<Kept | undefined> = store.get(ONLY)
    read.onsuccess = () => {
      if (read.result?.address !== address) return
      store.put({ ...read.result, ...changed }, ONLY)
    }
    return read
  })
}

export async function clearKept(): Promise<void> {
  await run('readwrite', (store) => store.delete(ONLY))
}
