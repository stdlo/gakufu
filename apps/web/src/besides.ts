// What syncs beside the scores and the songs: a book, what is written on one of
// its pages, and the scan a score was read from. Each has a small record of its
// own, in which syncing sees that it was changed, so that no page is read for
// that.

import type { BesideKind, FileName } from '@gakufu/place'
import { newMark } from './stored.ts'

export const BESIDES = 'besides'

// Why something is still on this device only: its files are to be sent, wait for
// a network that is not paid for by what it carries, are too large for the room
// that is left, are too many for one day, or can't be kept by the server; or it is
// to be asked which of them the server has, or some are neither there nor here.
export type Held =
  | 'toSend'
  | 'paidNetwork'
  | 'roomFull'
  | 'serverFull'
  | 'manyFiles'
  | 'noFiles'
  | 'unsure'
  | 'lacking'

// A score's scan as one file: where in it each page is, and then how the music
// lies on them.
export type SentScan = {
  file: FileName
  pages: { type: string; from: number; to: number }[]
  layout: { from: number; to: number }
}

export type Beside = {
  id: string
  // When its owner last changed it, and the mark of that write, as a score has.
  updated: number
  written: string
  // The files it names at the place.
  files: string[]
  held?: Held
} & (
  | { kind: 'book'; of: string }
  // The writing on the page with that number, of a book.
  | { kind: 'marks'; of: string; page: number }
  // A score's. Without what was sent, and with nothing held, it has none.
  | { kind: 'scan'; of: string; scan?: SentScan }
)

export const bookId = (book: string) => `book.${book}`
export const marksId = (book: string, page: number) => `marks.${book}.${page}`
export const scanId = (score: string) => `scan.${score}`

// Each of the package's kinds, whose own list is only fetched with syncing.
const KINDS: Record<BesideKind, true> = { book: true, marks: true, scan: true }

// Whether an id is one of these, which no score may have then.
export function isBesideId(id: string): boolean {
  return Object.keys(KINDS).some((kind) => id.startsWith(`${kind}.`))
}

// The records of all that is written on a book's pages.
export function marksOf(book: string): IDBKeyRange {
  return IDBKeyRange.bound(`marks.${book}.`, `marks.${book}.\uffff`)
}

// The records of every score's scan.
export function allScans(): IDBKeyRange {
  return IDBKeyRange.bound('scan.', 'scan.\uffff')
}

// Whether it is the record of a scan that a score still has.
export function isOfScan(beside: Beside): boolean {
  if (beside.kind !== 'scan') return false
  return beside.scan !== undefined || beside.held !== undefined
}

// When something is written, and the mark of that.
export const now = () => ({ updated: Date.now(), written: newMark() })

// A book that was changed, with the files it names, or why it is not sent yet.
export function besideOfBook(book: string, files: string[], held?: Held) {
  const id = bookId(book)
  const beside: Beside = { ...now(), id, kind: 'book', of: book, files }
  return held ? { ...beside, held } : beside
}

export function besideOfMarks(book: string, page: number): Beside {
  const id = marksId(book, page)
  return { ...now(), id, kind: 'marks', of: book, page, files: [] }
}

// A scan that is still to be sent, that was sent as `scan`, or that there is
// none any longer.
export function besideOfScan(
  score: string,
  scan: SentScan | 'toSend' | undefined,
): Beside {
  const isToSend = scan === 'toSend'
  return {
    ...now(),
    id: scanId(score),
    kind: 'scan',
    of: score,
    files: scan && !isToSend ? [scan.file.id] : [],
    ...(isToSend && { held: 'toSend' }),
    ...(scan && !isToSend && { scan }),
  }
}
