// What this browser keeps of the person and their place: the two keys,
// which no script can read out again, and how far syncing has come. It is
// in a database of its own, made only once a place is chosen.

export type Kept = {
  address: string
  // The place's own name for itself.
  name: string
  // The public half of the signing key.
  key: string
  signing: CryptoKey
  sealing: CryptoKey
  // The place's change number that the library is in step with.
  since: number
  // Whether a passkey made on this device holds the secret.
  hasPasskey: boolean
}

const STORE = 'identity'
const ONLY = 'only'

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('gakufu-place', 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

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

export async function clearKept(): Promise<void> {
  await run('readwrite', (store) => store.delete(ONLY))
}
