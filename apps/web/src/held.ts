// What the library lists, as it is read from storage.

import {
  listBookIds,
  listLists,
  listScores,
  type Listed,
  type Stored,
} from './db.ts'
import { loadPages } from './lazy.ts'
import type { ScoreList } from './lists.ts'
import { chooseSetting, getSettings } from './settings.ts'
import { listingOf } from './stored.ts'

export type Held = {
  scores: Listed[]
  lists: ScoreList[]
  // The books whose pages are here.
  bookIds: string[]
}

export async function readHeld(): Promise<Held> {
  const [scores, lists, bookIds] = await Promise.all([
    listScores(),
    listLists(),
    listBookIds(),
  ])
  return { scores, lists, bookIds }
}

// Reads what the library holds as it is opened. The first time there is
// anything a book could be among, each book from before the library showed one
// as a row is made one. Where what does that can't be fetched, it is left for
// another time.
export async function openHeld(): Promise<Held> {
  const held = await readHeld()
  const isGathered = getSettings().books === 'gathered'
  if (isGathered || held.lists.length + held.bookIds.length === 0) return held
  const pages = await loadPages().catch(() => undefined)
  if (!pages) return held
  await pages.gatherBooks()
  chooseSetting('books', 'gathered')
  return readHeld()
}

// One score listed as it was just read. The others are left as they are, which
// takes no longer the more scores there are.
export function withRead(held: Held, stored: Stored): Held {
  return {
    ...held,
    scores: held.scores.map((listed) =>
      listed.id === stored.id ? listingOf(stored) : listed,
    ),
  }
}
