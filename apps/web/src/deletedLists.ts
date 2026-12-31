// The lists that were deleted on this device and can still be put back, each as
// it was. A list is kept in this browser alone, and so is what is left of it:
// beside the library, where nothing takes it for a list that is there.

import { withoutGone, type ScoreList } from './lists.ts'
import { isPastUndo } from './stored.ts'

export type DeletedList = { list: ScoreList; deleted: number }

const KEY = 'gakufu.deletedLists'

// What is there was written by `keep` alone, so what tells it from something
// else is enough.
function isDeletedList(value: unknown): value is DeletedList {
  return (
    typeof value === 'object' &&
    value !== null &&
    'deleted' in value &&
    typeof value.deleted === 'number' &&
    'list' in value &&
    typeof value.list === 'object' &&
    value.list !== null &&
    'scores' in value.list &&
    Array.isArray(value.list.scores)
  )
}

function stored(): DeletedList[] {
  try {
    const all: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(all) ? all.filter(isDeletedList) : []
  } catch {
    // Storage that is blocked or holds something else has none.
    return []
  }
}

function keep(all: DeletedList[]): void {
  if (all.length === 0) localStorage.removeItem(KEY)
  else localStorage.setItem(KEY, JSON.stringify(all))
}

export function deletedLists(): DeletedList[] {
  return stored().filter(({ deleted }) => !isPastUndo(deleted))
}

// Keeps a list to be put back. It throws where the browser refuses, so that the
// list is then not deleted.
export function keepDeletedList(list: ScoreList): void {
  const others = stored().filter((one) => one.list.id !== list.id)
  keep([...others, { list, deleted: Date.now() }])
}

// A list was put back, or deleted for good.
export function forgetDeletedList(id: string): void {
  const all = stored()
  const others = all.filter(({ list }) => list.id !== id)
  if (others.length < all.length) keep(others)
}

// Clears the lists that were deleted too long ago to be put back, and takes the
// scores that are gone for good out of the others.
export function clearDeletedLists(gone: ReadonlySet<string>): void {
  const all = stored()
  if (all.length === 0) return
  const left = all
    .filter(({ deleted }) => !isPastUndo(deleted))
    .flatMap(({ list, deleted }) => {
      const without = withoutGone(list, gone)
      return without ? [{ list: without, deleted }] : []
    })
  keep(left)
}
