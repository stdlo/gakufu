// Reads the books in the library and the scores that are pages of them. What
// changes them is in `changeBooks.ts`, which is fetched with what shows them.

import type { Book } from '@gakufu/pages'
import { BOOKS, run, type StoredBook } from '../db.ts'
import type { StoredPiece } from '../stored.ts'

export async function loadBook(id: string): Promise<Book | undefined> {
  const stored = await run<StoredBook | undefined>(BOOKS, 'readonly', (store) =>
    store.get(id),
  )
  return stored?.begun === undefined ? stored : undefined
}

// A score that is pages, unless it is deleted.
export async function loadPiece(id: string): Promise<StoredPiece | undefined> {
  const stored = await run<StoredPiece | undefined>(
    'pieces',
    'readonly',
    (store) => store.get(id),
  )
  return stored?.deleted === undefined ? stored : undefined
}
