// Sends the files of what is too large for one write: the pages of books, and
// scans. It is no part of a sync, which waits for none of it: a book is synced
// once all of its files are at the place, so that no other device is shown one
// that is half there.
//
// Each file that came is noted at once, so that a device that was closed goes on
// with the next. One tab at a time does it. Why something can't be sent is noted
// where it stands, and it is tried again after a later sync, by the rule for what
// the place refused.

import { filesOf, PlaceError, type Files, type Reason } from '@gakufu/place'
import {
  BESIDES,
  besideOfScan,
  type Beside,
  type Held,
  type SentScan,
} from '../besides.ts'
import { keysHere, loadBytes } from '../book/bookBytes.ts'
import { loadBook } from '../book/books.ts'
import type { PagesWorker } from '../book/drawing.ts'
import {
  lacking,
  leftToSend,
  nextPack,
  type Need,
  type Pack,
} from '../book/packs.ts'
import { putKeptBook } from '../book/putBook.ts'
import { inTransaction, read } from '../book/reading.ts'
import {
  BOOKS,
  listEntries,
  loadSource,
  run,
  type Source,
  type StoredBook,
} from '../db.ts'
import { loadPages } from '../lazy.ts'
import { tellSynced } from '../place.ts'
import { isToBeTold, type Noted } from '../stored.ts'
import { loadKept, type Kept } from './identity.ts'
import { isPaidNetwork } from './network.ts'
import { refusals } from './refusals.ts'
import { roomLeft } from './roomLeft.ts'

// Why something is not sent now, which is noted of it.
class NotNow extends Error {
  readonly held: Held

  constructor(held: Held) {
    super(held)
    this.held = held
  }
}

// The place was left, or another taken, while files were being sent.
class LeftPlace extends Error {}

const HELD_FOR: Partial<Record<Reason, Held>> = {
  roomFull: 'roomFull',
  serverFull: 'serverFull',
  manyFiles: 'manyFiles',
  noFiles: 'noFiles',
}

function heldFor(error: unknown): Held | undefined {
  if (error instanceof NotNow) return error.held
  const reason = error instanceof PlaceError ? error.reason : undefined
  return reason && HELD_FOR[reason]
}

// Changes a record beside the scores, and leaves when its owner last changed it.
async function changeBeside(
  id: string,
  change: (beside: Beside) => Beside,
): Promise<void> {
  await inTransaction([BESIDES], 'readwrite', async (transaction) => {
    const beside = await read<Beside>(transaction, BESIDES, id)
    if (!beside) return
    const { updated } = beside
    transaction.objectStore(BESIDES).put({ ...change(beside), updated })
  })
}

const hold = (id: string, held: Held) =>
  changeBeside(id, (beside) => ({ ...beside, held }))

// Changes which files a book has, as it is stored then. That is not a change of
// its owner's.
async function changePacks(
  { id, of }: Beside,
  change: (packs: Pack[]) => Pack[],
): Promise<void> {
  const stores = [BOOKS, BESIDES]
  await inTransaction(stores, 'readwrite', async (transaction) => {
    const book = await read<StoredBook>(transaction, BOOKS, of)
    const beside = await read<Beside>(transaction, BESIDES, id)
    if (!book || !beside) return
    const packs = change(book.packs ?? [])
    const put = putKeptBook(transaction, { ...book, packs })
    const { updated } = beside
    transaction.objectStore(BESIDES).put({ ...put, updated })
  })
}

// Sends what this device has, as the person whose keys are `kept`.
class Carrier {
  readonly #kept: Kept
  readonly #files: Files
  // Draws pages as they came, once one is to be sent so.
  #worker: PagesWorker | undefined

  constructor(kept: Kept) {
    this.#kept = kept
    this.#files = filesOf(kept.address, kept)
  }

  end(): void {
    this.#worker?.end()
  }

  // Fails once the place is no longer this browser's, or for what is not to be
  // sent over this network.
  async #goOn(): Promise<void> {
    const kept = await loadKept()
    if (kept?.address !== this.#kept.address || kept.key !== this.#kept.key) {
      throw new LeftPlace()
    }
    if (isPaidNetwork()) throw new NotNow('paidNetwork')
  }

  // Fails for something that takes more bytes than are left. Nothing of it is
  // sent then: a part of a book is of no use elsewhere.
  async #needRoom(bytes: number): Promise<void> {
    const left = await roomLeft()
    if (left === undefined) throw new NotNow('noFiles')
    if (bytes > left) throw new NotNow('roomFull')
  }

  async #bytesOf(book: StoredBook, need: Need): Promise<Blob> {
    const stored = await loadBytes(book.id, need.kind, need.number)
    if (stored) return stored
    const page = book.pages.find(({ number }) => number === need.number)
    if (need.kind !== 'picture' || !page || book.isBrought) {
      throw new NotNow('lacking')
    }
    const { PagesWorker } = await loadPages()
    this.#worker ??= new PagesWorker()
    return this.#worker.asItCame(book, page)
  }

  // Forgets the files that the place does not have, where what was in them is
  // here to be sent again.
  async #askWhich(beside: Beside, book: StoredBook): Promise<void> {
    const gone: Pack[] = []
    for (const pack of book.packs ?? []) {
      if (!(await this.#files.isWhole(pack))) gone.push(pack)
    }
    const here = await keysHere(book.id)
    const isHere = ({ kind, number }: Need) =>
      here.some((one) => one.kind === kind && one.number === number) ||
      (kind === 'picture' && !book.isBrought)
    if (gone.some(({ holds }) => !holds.every(isHere))) {
      throw new NotNow('lacking')
    }
    await changePacks(beside, (packs) =>
      packs.filter(({ id }) => !gone.some((one) => one.id === id)),
    )
  }

  async sendBook(beside: Beside): Promise<void> {
    await this.#goOn()
    const first = await loadBook(beside.of)
    if (!first) return
    const isUnsure = beside.held === 'unsure' || beside.held === 'lacking'
    if (isUnsure) await this.#askWhich(beside, first)
    else await this.#needRoom(leftToSend(first))
    for (;;) {
      await this.#goOn()
      const book = await loadBook(beside.of)
      const needs = book ? lacking(book) : []
      if (!book || needs.length === 0) return
      const { file, holds } = await nextPack(book, needs, (need) =>
        this.#bytesOf(book, need),
      )
      const { id, bytes } = await this.#files.put(file)
      await changePacks(beside, (packs) => [...packs, { id, bytes, holds }])
      tellSynced()
    }
  }

  async sendScan(beside: Beside): Promise<void> {
    await this.#goOn()
    const source = await loadSource(beside.of)
    if (!source) throw new NotNow('lacking')
    const { file, scan } = asOneFile(source)
    await this.#needRoom(file.size)
    const name = await this.#files.put(file)
    await changeBeside(beside.id, (now) =>
      now.written === beside.written
        ? besideOfScan(beside.of, { ...scan, file: name })
        : now,
    )
  }

  // Takes away the files of what was deleted here for good, once the place was
  // told of that.
  async drop({ id, drops = [] }: Noted): Promise<void> {
    for (const file of drops) await this.#files.remove(file)
    // There is room now for what there was none for.
    refusals.endWaits()
    await inTransaction(['noted'], 'readwrite', async (transaction) => {
      const noted = await read<Noted>(transaction, 'noted', id)
      if (!noted) return
      const { drops: _, ...rest } = noted
      transaction.objectStore('noted').put(rest)
    })
  }
}

// A scan as one file: its pages, and then how the music lies on them.
function asOneFile({ pages, layout }: Source): {
  file: Blob
  scan: Omit<SentScan, 'file'>
} {
  let at = 0
  const partOf = (blob: Blob) => {
    const from = at
    at += blob.size
    return { from, to: at }
  }
  const last = new Blob([JSON.stringify(layout)])
  const scan = {
    pages: pages.map((page) => ({ type: page.type, ...partOf(page) })),
    layout: partOf(last),
  }
  return { file: new Blob([...pages, last]), scan }
}

// What the rule for refusals knows the files of something by, and it as its
// owner has it.
const filesFor = (id: string) => `${id} files`
const asOwned = ({ updated }: Beside) => String(updated)

// Whether something went wrong other than that the place was out of reach.
const isAnswered = (error: unknown) =>
  !(error instanceof PlaceError && error.status === undefined)

// Sends one of them, and notes why it could not be. It resolves with whether
// others may still be sent.
async function sendOne(carrier: Carrier, beside: Beside): Promise<boolean> {
  try {
    if (beside.kind === 'book') await carrier.sendBook(beside)
    else await carrier.sendScan(beside)
    return true
  } catch (error) {
    if (error instanceof LeftPlace) return false
    const held = heldFor(error)
    // Nothing was asked for what waits for another network.
    if (held !== 'paidNetwork' && error instanceof Error && isAnswered(error)) {
      refusals.note(filesFor(beside.id), asOwned(beside), error)
    }
    if (held && held !== beside.held) await hold(beside.id, held)
    if (error instanceof PlaceError && !held) return error.isOfOne
    // One that is too large leaves room for a smaller one, and one that this
    // device fails at holds up no other.
    if (!held) console.error(error)
    return !held || held === 'roomFull' || held === 'lacking'
  }
}

const LACKING = 'files lacking'
let isLackingAsked = false

// Marks what names a file that the place no longer has whole, as after its
// bytes were lost, so that a device that has what was in it sends it again. It
// is asked once each time the app is opened.
async function askLacking(kept: Kept, besides: Beside[]): Promise<void> {
  if (isLackingAsked || refusals.isWaiting(LACKING, '')) return
  let lost: string[]
  try {
    lost = await filesOf(kept.address, kept).lacking()
  } catch (error) {
    if (!(error instanceof PlaceError && isAnswered(error))) throw error
    refusals.note(LACKING, '', error)
    return
  }
  isLackingAsked = true
  for (const { id, held, files } of besides) {
    if (!held && files.some((file) => lost.includes(file))) {
      await hold(id, 'unsure')
    }
  }
}

async function toCarry(): Promise<{ besides: Beside[]; needed: Beside[] }> {
  const { entries, besides } = await listEntries()
  const scores = new Set<string | undefined>(
    entries.flatMap(({ listed: { id, book, deleted } }) =>
      deleted === undefined ? [id, book] : [],
    ),
  )
  const all = besides.map(({ beside }) => beside)
  return { besides: all, needed: all.filter(({ of }) => scores.has(of)) }
}

async function carryAll(kept: Kept): Promise<boolean> {
  await askLacking(kept, (await toCarry()).needed)
  const { needed } = await toCarry()
  const held = needed
    .filter((one) => one.held)
    .filter((one) => !refusals.isWaiting(filesFor(one.id), asOwned(one)))
    .toSorted((one, other) => other.updated - one.updated)
  const notes = await run<Noted[]>('noted', 'readonly', (store) =>
    store.getAll(),
  )
  const told = notes.filter(
    (noted) =>
      noted.drops &&
      !isToBeTold({ stored: undefined, noted }) &&
      !refusals.isWaiting(filesFor(noted.id), ''),
  )
  if (held.length + told.length === 0) return false
  const carrier = new Carrier(kept)
  try {
    for (const noted of told) {
      try {
        await carrier.drop(noted)
      } catch (error) {
        if (!(error instanceof PlaceError)) throw error
        if (isAnswered(error)) refusals.note(filesFor(noted.id), '', error)
        break
      }
    }
    for (const beside of held) {
      if (!(await sendOne(carrier, beside))) break
      tellSynced()
    }
  } finally {
    carrier.end()
    tellSynced()
  }
  const now = await toCarry()
  return now.besides.some(
    (beside) => !beside.held && held.some(({ id }) => id === beside.id),
  )
}

// Sends what waits to be, in one tab at a time, and resolves with whether
// something can be synced now that could not before.
export async function carry(): Promise<boolean> {
  const kept = await loadKept()
  if (!kept) return false
  return navigator.locks.request(
    'gakufu-carrying',
    { ifAvailable: true },
    async (lock) => lock !== null && carryAll(kept),
  )
}
