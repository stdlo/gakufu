// What is written on the pages of a book, in the library: each line by itself,
// so that it is stored as it is written and nothing else is touched. A line that
// was erased leaves its number, so that another device's is erased too.

import type { Step, Stroke, Writing } from '@gakufu/pages'
import { BESIDES, besideOfMarks } from '../besides.ts'
import { library, MARKS, tellOfChange } from '../db.ts'
import { askToKeep } from '../keeping.ts'
import { keysOf } from './bookKeys.ts'
import { idOfLine, putThere, takenAway, type Line } from './lines.ts'

// A line as it is stored, under the book's id, the page's number, and its own.
type Kept = { page: number } & Line

// The lines on each page of a book, by the page's number.
export async function loadMarks(book: string): Promise<Writing['strokes']> {
  const database = await library()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(MARKS, 'readonly')
    const all: IDBRequest<Kept[]> = transaction
      .objectStore(MARKS)
      .getAll(keysOf(book))
    transaction.oncomplete = () => {
      const byPage = new Map<number, Stroke[]>()
      for (const line of all.result) {
        if (!('stroke' in line)) continue
        const { page, stroke } = line
        const there = byPage.get(page)
        if (there) there.push(stroke)
        else byPage.set(page, [stroke])
      }
      resolve(byPage)
    }
    transaction.onabort = () => reject(transaction.error)
  })
}

// Every line of one page, those that were erased too.
export function linesOnPage(
  transaction: IDBTransaction,
  book: string,
  page: number,
): Promise<Line[]> {
  return new Promise((resolve, reject) => {
    const read: IDBRequest<Kept[]> = transaction
      .objectStore(MARKS)
      .getAll(IDBKeyRange.bound([book, page], [book, page, []]))
    read.onsuccess = () =>
      resolve(read.result.map(({ page: _, ...line }) => line))
    read.onerror = () => reject(read.error)
  })
}

export function putLines(
  transaction: IDBTransaction,
  book: string,
  page: number,
  lines: Line[],
): void {
  const store = transaction.objectStore(MARKS)
  for (const line of lines) {
    const kept: Kept = { page, ...line }
    store.put(kept, [book, page, idOfLine(line)])
  }
}

// Stores what one step did. `isNew` says that its lines were never there before:
// they are then stored without reading anything, and the commit is asked for at
// once, since the app may be closed just as the pencil is lifted.
export async function saveStep(
  book: string,
  { page, come, gone }: Step,
  isNew: boolean,
): Promise<void> {
  const database = await library()
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction([MARKS, BESIDES], 'readwrite')
    const store = transaction.objectStore(MARKS)
    transaction.objectStore(BESIDES).put(besideOfMarks(book, page))
    const change = (id: number, made: (before: Line | undefined) => Line) => {
      const read: IDBRequest<Kept | undefined> = store.get([book, page, id])
      read.onsuccess = () =>
        putLines(transaction, book, page, [made(read.result)])
    }
    for (const { id } of gone) change(id, (line) => takenAway(id, line))
    if (isNew) {
      const lines = come.map((stroke) => putThere(stroke, undefined))
      putLines(transaction, book, page, lines)
    } else {
      for (const stroke of come) {
        change(stroke.id, (line) => putThere(stroke, line))
      }
    }
    if (isNew && gone.length === 0) transaction.commit()
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
  })
  tellOfChange()
  // The marks are stored whatever the browser answers.
  void askToKeep().catch(() => undefined)
}
