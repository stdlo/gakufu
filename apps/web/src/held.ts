// What the library lists, as it is read from storage.

import {
  listBookIds,
  listLists,
  listScores,
  type Listed,
  type Stored,
} from './db.ts'
import { deletedLists, type DeletedList } from './deletedLists.ts'
import { loadPages } from './lazy.ts'
import type { ScoreList } from './lists.ts'
import { chooseSetting, getSettings } from './settings.ts'
import { listingOf, markOf } from './stored.ts'

export type Held = {
  scores: Listed[]
  lists: ScoreList[]
  // The books whose pages are here.
  bookIds: string[]
  // The lists that can be put back.
  deletedLists: DeletedList[]
}

export async function readHeld(): Promise<Held> {
  const [scores, lists, bookIds] = await Promise.all([
    listScores(),
    listLists(),
    listBookIds(),
  ])
  // A book that was made one again since its list was deleted is there.
  const isBack = ({ list }: DeletedList) =>
    lists.some(({ id }) => id === list.id)
  return {
    scores,
    lists,
    bookIds,
    deletedLists: deletedLists().filter((one) => !isBack(one)),
  }
}

// Reads what the library holds as it is opened. The first time there is
// anything a book could be among, each book from before the library showed one
// as a row is made one. A tab that still runs an app from before that stores a
// book as a plain list again, which is made one again here. Where what does that
// can't be fetched, it is left for another time.
export async function openHeld(): Promise<Held> {
  const held = await readHeld()
  const isGathered = getSettings().books === 'gathered'
  const isToGather = isGathered
    ? held.lists.some(({ id, book }) => !book && held.bookIds.includes(id))
    : held.lists.length + held.bookIds.length > 0
  if (!isToGather) return held
  const pages = await loadPages().catch(() => undefined)
  if (!pages) return held
  if (isGathered) await pages.gatherAgain()
  else await pages.gatherBooks()
  chooseSetting('books', 'gathered')
  return readHeld()
}

// One score listed as it was just read, where it was stored again since it was
// listed. The others are left as they are, which takes no longer the more scores
// there are.
export function withRead(held: Held, stored: Stored): Held {
  return {
    ...held,
    scores: held.scores.map((listed) =>
      listed.id === stored.id && markOf(listed) !== markOf(stored)
        ? {
            ...listingOf(stored),
            ...(listed.hasPages && { hasPages: listed.hasPages }),
          }
        : listed,
    ),
  }
}
