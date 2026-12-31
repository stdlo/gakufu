// A folder of Gakufu files, as the script that turns books into notes makes
// one for each book: every piece in it comes into the library at once, as a book
// named for the folder.

import {
  listEntries,
  listLists,
  newId,
  restoreScores,
  saveList,
  saveScore,
  type Listed,
} from './db.ts'
import { loadReaders } from './lazy.ts'
import { newList, withScore, type ScoreList } from './lists.ts'
import { readBytes, saveWithOriginal } from './openedFile.ts'

// A long piece with every page it is on.
const MOST_BYTES = 200 * 1024 * 1024

// What the folder a file is right in is called.
function folderOf(file: File): string {
  return file.webkitRelativePath.split('/').at(-2) ?? ''
}

// What the library has, and the ids of what was deleted for good and that syncing
// still holds, each of which another device may put back.
type There = { listed: Map<string, Listed>; gone: Set<string> }

async function readThere(): Promise<There> {
  const { entries, gone } = await listEntries()
  return {
    listed: new Map(entries.map(({ listed }) => [listed.id, listed])),
    gone: new Set(gone.map(({ id }) => id)),
  }
}

// Saves one piece, unless the library has it, and gives its id: a file keeps
// the id it was made with, so that a folder can be brought in again once there
// is more in it. One that is in the trash is put back as a person left it.
async function savePiece(file: File, there: There): Promise<string> {
  const { pieceFromFile } = await loadReaders()
  const bytes = await readBytes(file, MOST_BYTES)
  const { score, original } = pieceFromFile(new TextDecoder().decode(bytes))
  const listed = there.listed.get(score.id)
  if (listed) {
    const isInTrash = listed.deleted !== undefined
    // It may have been deleted for good since, in another tab.
    if (!isInTrash || (await restoreScores([listed.id]))) return listed.id
  }
  const id = there.gone.has(score.id) ? newId() : score.id
  const piece = { ...score, id }
  if (original) await saveWithOriginal(piece, original)
  else await saveScore(piece)
  return id
}

// The book that has any of these pieces, whatever a person called it since, or
// else the one of this name.
function bookOf(
  lists: ScoreList[],
  name: string,
  pieces: string[],
): ScoreList | undefined {
  return (
    lists.find(({ book }) => book?.pieces.some((id) => pieces.includes(id))) ??
    lists.find((list) => list.book && list.name === name)
  )
}

// Puts pieces in their book, or in a new one of this name. One that the book had
// before stays where a person moved it, or out of it.
async function addToBook(name: string, pieces: string[]): Promise<void> {
  const list = bookOf(await listLists(), name, pieces) ?? newList(newId(), name)
  const own = list.book?.pieces ?? []
  const added = pieces.filter((id) => !own.includes(id))
  await saveList({
    ...added.reduce(withScore, list),
    book: { ...list.book, pieces: [...own, ...added] },
  })
}

// Whether the browser has no room, which it has for no later piece either.
function isFull(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'QuotaExceededError'
}

// Brings in the pieces of a folder, and of the folders in it, each a book of
// its own. Gives why each file that could not be opened was not.
export async function bringInFolder(files: File[]): Promise<string[]> {
  const pieces = files
    .filter(({ name }) => /\.gakufu$/i.test(name))
    .toSorted((a, b) =>
      a.webkitRelativePath.localeCompare(b.webkitRelativePath, undefined, {
        numeric: true,
      }),
    )
  if (pieces.length === 0) throw new Error('No Gakufu file is in it.')
  const there = await readThere()
  const refused: string[] = []
  for (const [folder, ofFolder = []] of Object.entries(
    Object.groupBy(pieces, folderOf),
  )) {
    const ids: string[] = []
    try {
      for (const file of ofFolder) {
        try {
          ids.push(await savePiece(file, there))
        } catch (error) {
          if (isFull(error)) throw error
          const why = error instanceof Error ? error.message : String(error)
          refused.push(`${file.name} could not be opened. ${why}`)
        }
      }
    } finally {
      if (ids.length > 0) await addToBook(folder, ids)
    }
  }
  return refused
}
