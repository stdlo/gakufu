// Frees the room that pages take on this device, and leaves them on the server
// and on the person's other devices. It is no deletion: the score stays in the
// library, and opening it fetches its pages again.
//
// Only what the server is asked for and has goes. What a book came as is not
// sent where its cleaned pages are, so that stays on the device that took it.

import { filesOf } from '@gakufu/place'
import { BESIDES, bookId, type Beside } from '../besides.ts'
import { BOOKS, type StoredBook } from '../db.ts'
import { loadKept } from '../place/identity.ts'
import { whyNot } from '../place/standingWords.ts'
import { tellSynced } from '../place.ts'
import { isInStep, type Noted } from '../stored.ts'
import { keysHere } from './bookBytes.ts'
import { BOOK_BYTES } from './bookKeys.ts'
import { changeWanted } from './bringing.ts'
import { neededFor, packWith, type Need } from './packs.ts'
import { inTransaction, read } from './reading.ts'

// Why pages stay on this device, in words.
export class StaysHere extends Error {}

const NOT_SYNCED = 'It isn’t synced yet, so it stays here. Try again soon.'

const NOT_THERE = 'The server doesn’t have all of it, so it stays here.'

// Whether the server has a book as it is here, by what syncing noted.
async function isSynced(
  transaction: IDBTransaction,
  book: string,
): Promise<boolean> {
  const id = bookId(book)
  const beside = await read<Beside>(transaction, BESIDES, id)
  const noted = await read<Noted>(transaction, 'noted', id)
  return !beside?.held && !noted?.isAway && isInStep({ stored: beside, noted })
}

const has = (needs: { kind: string; number: number }[], need: Need) =>
  needs.some(({ kind, number }) => kind === need.kind && number === need.number)

// Those of some records that the server has, whose files are each asked for once.
async function thereAlso(book: StoredBook, needs: Need[]): Promise<Need[]> {
  const kept = await loadKept()
  if (!kept) throw new StaysHere(NOT_SYNCED)
  const files = filesOf(kept.address, kept)
  const whole = new Map<string, boolean>()
  const there: Need[] = []
  for (const need of needs) {
    const pack = packWith(book, need)?.pack
    if (!pack) continue
    const isWhole = whole.get(pack.id) ?? (await files.isWhole(pack))
    whole.set(pack.id, isWhole)
    if (isWhole) there.push(need)
  }
  return there
}

// Takes some pages of a book, by their own numbers, off this device.
export async function removeHere(
  book: StoredBook,
  numbers: number[],
): Promise<void> {
  const { id, pages } = book
  const wanted = book.wanted ?? pages.map(({ number }) => number)
  const left = neededFor(
    book,
    pages.filter(
      ({ number }) => wanted.includes(number) && !numbers.includes(number),
    ),
  )
  const here = await keysHere(id)
  const over = neededFor(book, pages).filter(
    (need) => has(here, need) && !has(left, need),
  )
  const there = await thereAlso(book, over).catch((error: unknown) => {
    if (error instanceof StaysHere) throw error
    throw new StaysHere(`${whyNot(error)} The pages stay here.`)
  })
  if (there.length < over.length) throw new StaysHere(NOT_THERE)
  const stores = [BOOKS, BOOK_BYTES, BESIDES, 'noted']
  await inTransaction(stores, 'readwrite', async (transaction) => {
    const now = await read<StoredBook>(transaction, BOOKS, id)
    if (!now || !(await isSynced(transaction, id))) {
      throw new StaysHere(NOT_SYNCED)
    }
    for (const need of there) {
      if (!packWith(now, need)) continue
      transaction.objectStore(BOOK_BYTES).delete([id, need.kind, need.number])
    }
  })
  await changeWanted(id, (all) => all.filter((one) => !numbers.includes(one)))
  tellSynced()
}
