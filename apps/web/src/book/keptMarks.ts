// What is written on the pages of a book, in the library: each line by itself,
// so that it is stored as it is written and nothing else is touched.

import type { Step, Stroke, Writing } from '@gakufu/pages'
import { library, MARKS } from '../db.ts'
import { askToKeep } from '../keeping.ts'
import { keysOf } from './bookBytes.ts'

// A line as it is stored, under the book's id, the page's number, and its own.
type Kept = { page: number; stroke: Stroke }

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
      for (const { page, stroke } of all.result) {
        const there = byPage.get(page)
        if (there) there.push(stroke)
        else byPage.set(page, [stroke])
      }
      resolve(byPage)
    }
    transaction.onabort = () => reject(transaction.error)
  })
}

// Stores what one step did. The commit is asked for at once, since the app may
// be closed just as the pencil is lifted.
export async function saveStep(
  book: string,
  { page, come, gone }: Step,
): Promise<void> {
  const database = await library()
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(MARKS, 'readwrite')
    const store = transaction.objectStore(MARKS)
    for (const { id } of gone) store.delete([book, page, id])
    for (const stroke of come) {
      const kept: Kept = { page, stroke }
      store.put(kept, [book, page, stroke.id])
    }
    transaction.commit()
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
  })
  // The marks are stored whatever the browser answers.
  void askToKeep().catch(() => undefined)
}
