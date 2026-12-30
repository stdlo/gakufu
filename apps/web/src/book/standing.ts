// How each score that is pages stands: whether all of it is synced, and if not
// why, and how much of it is on this device. It is worked out from the records
// beside the scores, and once for all the scores that are shown.

import type { Beside, Held } from '../besides.ts'
import { BOOKS, listEntries, run, type StoredBook } from '../db.ts'
import { isKeptAtPlace, type Noted, type StoredPiece } from '../stored.ts'
import { partsOf } from '@gakufu/pages'
import { loadBook, loadPiece } from './books.ts'
import { bringScan, keepHere, notHere } from './bringing.ts'
import { removeHere } from './freeing.ts'
import { sizeInWords } from './inWords.ts'
import { sentOf, takesToSend } from './packs.ts'

type Stands = {
  // The place has the score, its book, and all that is written on its pages.
  isSynced: boolean
  // Why the book is not at the place, if it isn't.
  held?: Held
  // How much of the book is sent, of about how many bytes.
  sent: number
  takes: number
  // How many of its pages are here, of how many.
  here: number
  of: number
}

// The same with what is said of it: where the pages are, unless all of them are
// here and synced, and why a book is not.
export type PagesStanding = Stands & { where?: string; why?: string }

type AllStandings = Map<string, Stands>

// Said of a book whose pages are not synced yet, where they are to be.
const ON_THIS_DEVICE = 'On this device only'

// How much of some pages is on this device, where not all of it is.
function hereInWords({ here, of }: Stands): string | undefined {
  if (here === of) return undefined
  return here === 0 ? 'Not on this device' : `${here} of ${of} pages here`
}

// Why a book is on this device only, and what to do, where there is more to say
// than that it is.
function heldInWords({ held, sent, takes }: Stands): string | undefined {
  switch (held) {
    case 'toSend':
      return sent > 0 && takes > 0
        ? `Syncing: ${Math.min(99, Math.round((sent / takes) * 100))}%.`
        : undefined
    case 'paidNetwork':
      return `Waits for Wi-Fi: it takes ${sizeInWords(takes)}.`
    case 'roomFull':
      return `Needs ${sizeInWords(takes)} of room. Delete a book you don’t need.`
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

async function roomOf(
  book: StoredBook,
  numbers: number[],
): Promise<Pick<Stands, 'here' | 'of' | 'sent' | 'takes'>> {
  const lacks = await notHere(book, numbers)
  const isAway = (page: number) =>
    lacks.some(({ kind, number }) => kind === 'pdf' || number === page)
  return {
    here: numbers.filter((page) => !isAway(page)).length,
    of: numbers.length,
    sent: sentOf(book),
    takes: takesToSend(book),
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
  const notes = new Map(entries.map(({ listed, noted }) => [listed.id, noted]))
  const isKept = (one: { beside: Beside; noted: Noted | undefined }) =>
    !one.beside.held && isKeptAtPlace({ stored: one.beside, noted: one.noted })
  const standings: AllStandings = new Map()
  for (const stored of pieces) {
    const { id, piece } = stored
    const book = books.find((one) => one.id === piece.book)
    if (!book) continue
    const numbers = numbersOf(stored, book)
    const ofBook = besides.filter(({ beside }) => beside.of === book.id)
    const ofIt = ofBook.filter(
      ({ beside }) => beside.kind !== 'marks' || numbers.includes(beside.page),
    )
    const held = ofBook.find(({ beside }) => beside.kind === 'book')?.beside
      .held
    standings.set(id, {
      isSynced:
        isKeptAtPlace({ stored, noted: notes.get(id) }) && ofIt.every(isKept),
      ...(held && { held }),
      ...(await roomOf(book, numbers)),
    })
  }
  return standings
}

let reading: Promise<AllStandings> | undefined

// How some scores stand together, of those of them that are pages, and nothing
// where none is. Rows that ask at one time share what is read for it.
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
    isSynced: sum.isSynced && one.isSynced,
    here: sum.here + one.here,
    of: sum.of + one.of,
  }))
  const where = together.held ? ON_THIS_DEVICE : hereInWords(together)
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
// without a network. It fails with why it could not, in words.
export async function keepAllHere(ids: string[]): Promise<void> {
  for (const id of ids) {
    const pages = await pagesOf(id)
    if (!pages) {
      await bringScan(id, true)
      continue
    }
    const { book, numbers } = pages
    const whyNot = await keepHere(book.id, numbers, { isAsked: true })
    if (whyNot) throw new Error(whyNot)
  }
}

// Takes the pages of some scores off this device alone.
export async function removeAllHere(ids: string[]): Promise<void> {
  for (const id of ids) {
    const pages = await pagesOf(id)
    if (pages) await removeHere(pages.book, pages.numbers)
  }
}
