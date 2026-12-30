// Fetches the pages of a book that another device sent, and puts them in the
// library: the one in sight first, as the worker that draws it asks for it, and
// then the rest of what is wanted. What came stays here until it is removed, so
// that it is there without a network. A fetch that breaks off leaves each file
// that came, and goes on with the next.

import { filesOf, PlaceError } from '@gakufu/place'
import { BESIDES, scanId, type Beside } from '../besides.ts'
import {
  BOOKS,
  loadSource,
  putFetchedSource,
  run,
  type StoredBook,
} from '../db.ts'
import { loadKept } from '../place/identity.ts'
import { isPaidNetwork } from '../place/network.ts'
import { tellSynced } from '../place.ts'
import { keysHere } from './bookBytes.ts'
import { BOOK_BYTES } from './bookKeys.ts'
import { loadBook } from './books.ts'
import { neededFor, packWith, type Need, type Pack } from './packs.ts'
import { inTransaction, read } from './reading.ts'

const NOT_SENT = 'This page is on the device that took it, not on the server.'
const NO_PLACE = 'This page is on another device. Turn on syncing to fetch it.'
const NO_NETWORK = 'This page isn’t on this device yet. It needs the network.'
const NO_ROOM = 'No room for this page here. Remove another book from here.'

// Stores what a file holds, each record by itself, unless the book no longer has
// them so.
async function store(book: string, pack: Pack, file: Blob): Promise<void> {
  const records = await Promise.all(
    pack.holds.map(async (item) => ({
      item,
      bytes: await file.slice(item.from, item.to).arrayBuffer(),
    })),
  )
  await inTransaction([BOOKS, BOOK_BYTES], 'readwrite', async (transaction) => {
    const now = await read<StoredBook>(transaction, BOOKS, book)
    for (const { item, bytes } of records) {
      if (!now || packWith(now, item)?.pack.id !== pack.id) continue
      const { kind, number, type } = item
      transaction
        .objectStore(BOOK_BYTES)
        .put({ type, bytes }, [book, kind, number])
    }
  })
}

async function fetchPack(
  book: string,
  pack: Pack,
): Promise<string | undefined> {
  const kept = await loadKept()
  if (!kept) return NO_PLACE
  try {
    const file = await filesOf(kept.address, kept).read(pack)
    if (!file) return NOT_SENT
    await store(book, pack, file)
    return undefined
  } catch (error) {
    if (error instanceof PlaceError) return NO_NETWORK
    const isFull =
      error instanceof DOMException && error.name === 'QuotaExceededError'
    if (isFull) return NO_ROOM
    throw error
  }
}

// The files that are on their way, so that none is fetched twice at one time.
const coming = new Map<string, Promise<string | undefined>>()

// Fetches the file that has some bytes of a book, and resolves with why it could
// not, in words, if so.
export async function bring(
  book: string,
  wanted: Pick<Need, 'kind' | 'number'>,
): Promise<string | undefined> {
  const stored = await loadBook(book)
  const page = stored?.pages.find(({ number }) => number === wanted.number)
  const version = wanted.kind === 'cleaned' ? page?.version : undefined
  const need = { ...wanted, ...(version && { version }) }
  const pack = stored && packWith(stored, need)?.pack
  if (!pack) return NOT_SENT
  const key = `${book} ${pack.id}`
  const come =
    coming.get(key) ??
    fetchPack(book, pack).finally(() => {
      coming.delete(key)
      tellSynced()
    })
  coming.set(key, come)
  return come
}

// What some pages of a book need that is not on this device.
export async function notHere(
  book: StoredBook,
  numbers: number[],
): Promise<Need[]> {
  const keys = await keysHere(book.id)
  const here = new Set(keys.map(({ kind, number }) => `${kind} ${number}`))
  const pages = numbers.flatMap(
    (number) => book.pages.find((page) => page.number === number) ?? [],
  )
  return neededFor(book, pages).filter(
    ({ kind, number }) => !here.has(`${kind} ${number}`),
  )
}

// Whether some book has pages that are on the server and not on this device.
export async function arePagesAway(): Promise<boolean> {
  const books = await run<StoredBook[]>(BOOKS, 'readonly', (store) =>
    store.getAll(),
  )
  for (const book of books) {
    const numbers = book.pages.map(({ number }) => number)
    if ((await notHere(book, numbers)).length > 0) return true
  }
  return false
}

// Changes which pages of a book are to be on this device, which no other hears
// of.
export async function changeWanted(
  id: string,
  change: (wanted: number[]) => number[],
): Promise<StoredBook | undefined> {
  return inTransaction([BOOKS], 'readwrite', async (transaction) => {
    const book = await read<StoredBook>(transaction, BOOKS, id)
    if (!book) return undefined
    const all = book.pages.map(({ number }) => number)
    const changed = change(book.wanted ?? all)
    const wanted = all.filter((number) => changed.includes(number))
    const { wanted: _, ...rest } = book
    const stored =
      wanted.length === all.length && !book.isBrought
        ? rest
        : { ...rest, wanted }
    transaction.objectStore(BOOKS).put(stored)
    return stored
  })
}

// The books whose pages were asked for with “Keep on this device”, which are
// then fetched whatever the network is.
const askedFor = new Set<string>()

// Fetches pages of a book in the order given, those that are not here, and
// resolves with why it stopped before the last, if it did.
async function bringPages(
  book: StoredBook,
  numbers: number[],
): Promise<string | undefined> {
  let last: Need | undefined
  for (;;) {
    // Looked at anew each time, since a file brings more than one page.
    const [need] = await notHere(book, numbers)
    if (!need) return undefined
    if (isPaidNetwork() && !askedFor.has(book.id)) return undefined
    if (last?.kind === need.kind && last.number === need.number) return NOT_SENT
    last = need
    const whyNot = await bring(book.id, need)
    if (whyNot) return whyNot
  }
}

// Has pages of a book on this device from now on, and fetches them, those from
// `first` on before the others. With `isAsked` that is what was asked for, and
// not only what comes with reading it.
export async function keepHere(
  id: string,
  numbers: number[],
  options: { first?: number; isAsked?: boolean } = {},
): Promise<string | undefined> {
  const { first = 0, isAsked = false } = options
  if (isAsked) askedFor.add(id)
  const book = await changeWanted(id, (wanted) => [...wanted, ...numbers])
  if (!book) return undefined
  const at = Math.max(0, numbers.indexOf(first))
  return bringPages(book, [...numbers.slice(at), ...numbers.slice(0, at)])
}

// Fetches the scan of a score, where another device sent one and it is not here,
// and resolves with whether it came.
export async function bringScan(
  score: string,
  isAsked: boolean,
): Promise<boolean> {
  const beside = await run<Beside | undefined>(BESIDES, 'readonly', (store) =>
    store.get(scanId(score)),
  )
  const scan = beside?.kind === 'scan' ? beside.scan : undefined
  if (!scan || (isPaidNetwork() && !isAsked)) return false
  if (await loadSource(score)) return false
  const kept = await loadKept()
  const file = kept && (await filesOf(kept.address, kept).read(scan.file))
  if (!file) return false
  const layout = file.slice(scan.layout.from, scan.layout.to)
  await putFetchedSource({
    id: score,
    pages: scan.pages.map(({ type, from, to }) => file.slice(from, to, type)),
    layout: JSON.parse(await layout.text()),
  })
  return true
}

// Goes on with whatever is wanted on this device and has not come, in one tab at
// a time.
export async function bringWanted(): Promise<void> {
  await navigator.locks.request(
    'gakufu-bringing',
    { ifAvailable: true },
    async (lock) => {
      if (!lock) return
      const books = await run<StoredBook[]>(BOOKS, 'readonly', (store) =>
        store.getAll(),
      )
      for (const book of books) {
        const whyNot = await bringPages(book, book.wanted ?? [])
        if (whyNot) return
      }
    },
  )
}
