// Deleted scores that are pages which are nowhere any more: neither on this
// device nor at the place, as after another device took the files of a book away
// from there. There is nothing of them to put back.

import { partsOf } from '@gakufu/pages'
import { filesOf } from '@gakufu/place'
import { BESIDES, bookId, type Beside } from '../besides.ts'
import { BOOKS, run, type Listed, type StoredBook } from '../db.ts'
import { loadKept } from '../place/identity.ts'
import type { Noted, StoredPiece } from '../stored.ts'
import { notHere } from './bringing.ts'
import { packWith, type Pack } from './packs.ts'

function recordOf<T>(
  store: Parameters<typeof run>[0],
  id: string,
): Promise<T | undefined> {
  return run<T | undefined>(store, 'readonly', (records) => records.get(id))
}

// Whether the place has a file, or nothing where it can't be asked.
async function isAtPlace(pack: Pack): Promise<boolean | undefined> {
  const kept = await loadKept()
  if (!kept) return undefined
  try {
    return await filesOf(kept.address, kept).isWhole(pack)
  } catch {
    return undefined
  }
}

async function isLost({
  id,
  book: of = '',
}: Listed): Promise<boolean | undefined> {
  const stored = await recordOf<StoredPiece>('pieces', id)
  const book = await recordOf<StoredBook>(BOOKS, of)
  if (!stored || !book) return true
  const numbers = partsOf(stored.piece, book).flatMap(
    ({ page }) => book.pages[page]?.number ?? [],
  )
  const needs = await notHere(book, [...new Set(numbers)])
  if (needs.length === 0) return false
  const packs = needs.map((need) => packWith(book, need)?.pack)
  // The place keeps what a book names, unless another device cleared the book
  // or the place is known to have lost something of it.
  const beside = await recordOf<Beside>(BESIDES, bookId(of))
  const noted = await recordOf<Noted>('noted', bookId(of))
  const isKept = noted?.rev !== undefined && !noted.isAway && !beside?.held
  for (const pack of new Set(packs)) {
    if (!pack) return true
    const isThere = isKept || (await isAtPlace(pack))
    if (!isThere) return isThere === undefined ? undefined : true
  }
  return false
}

// Whether each of these scores, by its id, is pages that are nowhere, or nothing
// while that can't be known.
export async function whichAreLost(
  pieces: Listed[],
): Promise<Map<string, boolean | undefined>> {
  const areLost = new Map<string, boolean | undefined>()
  for (const piece of pieces) areLost.set(piece.id, await isLost(piece))
  return areLost
}
