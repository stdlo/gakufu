// How each score that is pages stands, and each with a scan: whether all of it
// is synced, and if not why, and how much of it is on this device. It is worked
// out from the records beside the scores, and once for all the scores that are
// shown.

import type { Beside, Held } from '../besides.ts'
import { BOOKS, listEntries, loadSource, run, type StoredBook } from '../db.ts'
import { syncIntoRoom } from '../place.ts'
import {
  isBesideKept,
  isKeptAtPlace,
  type Noted,
  type StoredPiece,
} from '../stored.ts'
import { partsOf } from '@gakufu/pages'
import { loadBook, loadPiece } from './books.ts'
import { bringScan, keepHere, notHere } from './bringing.ts'
import { removeHere } from './freeing.ts'
import { sizeInWords } from './inWords.ts'
import { leftToSend, takesToSend } from './packs.ts'

type Stands = {
  // What of it is here or not: its pages, or for a score of notes the scan it
  // was read from.
  what: 'pages' | 'scan'
  // The place has the score, its book or its scan, and all that is written on
  // its pages.
  isSynced: boolean
  // Why the book or the scan is not at the place as it is here, if it isn't, and
  // whether an earlier state of it is.
  held?: Held
  isThere: boolean
  // About how many bytes it takes at the place, and how many are still to go.
  takes: number
  left: number
  // How many of its pages are here, of how many.
  here: number
  of: number
}

// The same with what is said of it: where the pages are, unless all of them are
// here and synced, and why a book or a scan is not.
export type PagesStanding = Stands & { where?: string; why?: string }

type AllStandings = Map<string, Stands>

// Where the pages or the scan are, unless they are here and at the place.
function whereInWords(stands: Stands): string | undefined {
  const { what, held, isThere, here, of } = stands
  const isScan = what === 'scan'
  if (held && !isThere) {
    return isScan ? 'Its scan is on this device only' : 'On this device only'
  }
  if (here === of) return undefined
  if (isScan) return 'Its scan isn’t on this device'
  return here === 0 ? 'Not on this device' : `${here} of ${of} pages here`
}

// Why something is not synced, and what to do, where there is more to say than
// that it is not.
function heldInWords({ held, takes, left }: Stands): string | undefined {
  switch (held) {
    case 'toSend':
      return left < takes && takes > 0
        ? `Syncing: ${Math.min(99, Math.round((1 - left / takes) * 100))}%.`
        : undefined
    case 'paidNetwork':
      return `Waits for Wi-Fi: ${sizeInWords(left)} to go.`
    case 'roomFull':
      return `Needs ${sizeInWords(left)} of room. Delete a book you don’t need.`
    case 'serverFull':
      return 'The server is full. Ask who runs it.'
    case 'manyFiles':
      return 'A lot was sent today. The rest goes tomorrow.'
    case 'noFiles':
      return 'The server has no room for pages.'
    case 'lacking':
      return 'Pages are missing. Open Gakufu on the device that took them.'
    default:
      return undefined
  }
}

// The pages of a book that a score is on, each by its own number.
export function numbersOf(
  { piece }: Pick<StoredPiece, 'piece'>,
  book: StoredBook,
): number[] {
  const numbers = partsOf(piece, book).flatMap(
    ({ page }) => book.pages[page]?.number ?? [],
  )
  return [...new Set(numbers)]
}

async function pagesHere(
  book: StoredBook,
  numbers: number[],
): Promise<Pick<Stands, 'here' | 'of'>> {
  const lacks = await notHere(book, numbers)
  const isAway = (page: number) =>
    lacks.some(({ kind, number }) => kind === 'pdf' || number === page)
  return {
    here: numbers.filter((page) => !isAway(page)).length,
    of: numbers.length,
  }
}

type NotedBeside = { beside: Beside; noted: Noted | undefined }

// How what is beside a score stands at the place.
const atPlace = ({ beside, noted }: NotedBeside) => ({
  ...(beside.held && { held: beside.held }),
  isThere: noted?.rev !== undefined && !noted.isAway,
})

// How the scan stands that a score of notes was read from.
async function scanStands(
  { beside, noted }: NotedBeside,
  isScoreKept: boolean,
  isHere: boolean,
): Promise<Stands | undefined> {
  if (beside.kind !== 'scan' || (!beside.scan && !beside.held)) return undefined
  const { of, scan } = beside
  const source = beside.held && isHere ? await loadSource(of) : undefined
  const takes = (source?.pages ?? []).reduce((sum, { size }) => sum + size, 0)
  return {
    what: 'scan',
    isSynced: isScoreKept && isBesideKept({ beside, noted }),
    ...atPlace({ beside, noted }),
    takes,
    left: takes,
    here: isHere ? 1 : 0,
    of: scan || isHere ? 1 : 0,
  }
}

async function readStandings(): Promise<AllStandings> {
  const { entries, besides } = await listEntries()
  const pieces = await run<StoredPiece[]>('pieces', 'readonly', (store) =>
    store.getAll(),
  )
  const books = await run<StoredBook[]>(BOOKS, 'readonly', (store) =>
    store.getAll(),
  )
  const scansHere = await run<IDBValidKey[]>('sources', 'readonly', (store) =>
    store.getAllKeys(),
  )
  const kept = new Set(
    entries
      .filter(({ listed, noted }) => isKeptAtPlace({ stored: listed, noted }))
      .map(({ listed }) => listed.id),
  )
  const standings: AllStandings = new Map()
  for (const stored of pieces) {
    const { id, piece } = stored
    const book = books.find((one) => one.id === piece.book)
    const ofBook = besides.filter(({ beside }) => beside.of === piece.book)
    const beside = ofBook.find((one) => one.beside.kind === 'book')
    if (!book || !beside) continue
    const numbers = numbersOf(stored, book)
    const ofIt = ofBook.filter(
      ({ beside }) => beside.kind !== 'marks' || numbers.includes(beside.page),
    )
    standings.set(id, {
      what: 'pages',
      isSynced: kept.has(id) && ofIt.every(isBesideKept),
      ...atPlace(beside),
      takes: takesToSend(book),
      left: leftToSend(book),
      ...(await pagesHere(book, numbers)),
    })
  }
  for (const one of besides) {
    const { of } = one.beside
    const stands = await scanStands(one, kept.has(of), scansHere.includes(of))
    if (stands) standings.set(of, stands)
  }
  return standings
}

let reading: Promise<AllStandings> | undefined

// How some scores stand together, of those of them that are pages or have a
// scan, and nothing where none is or has. Rows that ask at one time share what
// is read for it.
export async function standingOf(
  ids: string[],
): Promise<PagesStanding | undefined> {
  reading ??= readStandings().finally(() => {
    reading = undefined
  })
  const all = await reading
  const standings = ids.flatMap((id) => all.get(id) ?? [])
  if (standings.length === 0) return undefined
  const together = standings.reduce((sum, one) => ({
    ...(one.held ? one : sum),
    what: one.what === 'pages' ? one.what : sum.what,
    isSynced: sum.isSynced && one.isSynced,
    here: sum.here + one.here,
    of: sum.of + one.of,
  }))
  const where = whereInWords(together)
  const why = heldInWords(together)
  return { ...together, ...(where && { where }), ...(why && { why }) }
}

async function pagesOf(
  id: string,
): Promise<{ book: StoredBook; numbers: number[] } | undefined> {
  const stored = await loadPiece(id)
  const book = stored && (await loadBook(stored.piece.book))
  return book && { book, numbers: numbersOf(stored, book) }
}

// Fetches all pages of some scores, and the scans of the others, to be there
// without a network. It fails with why some did not come.
export async function keepAllHere(ids: string[]): Promise<void> {
  for (const id of ids) {
    const pages = await pagesOf(id)
    if (!pages) {
      const whyNot = await bringScan(id, true)
      if (whyNot) throw whyNot
      continue
    }
    const { book, numbers } = pages
    const whyNot = await keepHere(book.id, numbers, { isAsked: true })
    if (whyNot) throw whyNot
  }
}

// Takes the pages of some scores off this device alone.
export async function removeAllHere(ids: string[]): Promise<void> {
  for (const id of ids) {
    const pages = await pagesOf(id)
    if (pages) await removeHere(pages.book, pages.numbers)
  }
  syncIntoRoom()
}
