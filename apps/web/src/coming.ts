// What an address of the library names, read before the screen goes over to it,
// so that what stands there while it is opened has each bar where its own will
// be.

import type { Score } from '@gakufu/core'
import type { Content } from '@gakufu/place'
import type { Song } from '@gakufu/song'
import { loadPiece } from './book/books.ts'
import { listScores, loadList, loadScore, type Named } from './db.ts'
import type { ReadIn } from './ListSteps.tsx'
import { listedAt, placeOf, scoresOf } from './lists.ts'
import { loadSong } from './song/songs.ts'

// What a link holds, and what the library has that is like it.
export type Linked = { content: Content; alreadyThere: Named | undefined }

export type Coming = { title: string; list?: ReadIn; linked?: Linked } & (
  | { score: Score }
  | { song: Song }
  | { pages: number }
)

export const IN_LIBRARY = '#/score/'

// The score an address of the library names, and the list it is read in.
export function namedAt(address: string): { id: string; list?: string } {
  const listed = listedAt(address)
  return listed?.score
    ? { id: listed.score, list: listed.list }
    : { id: decodeURIComponent(address.slice(IN_LIBRARY.length)) }
}

// The list a score is read in and the score's place there, or nothing when
// the list is gone or no longer has the score.
export async function readIn(
  list: string,
  score: string,
): Promise<ReadIn | undefined> {
  const [stored, library] = await Promise.all([loadList(list), listScores()])
  if (!stored) return undefined
  const pieces = scoresOf(stored, library)
  const place = placeOf(pieces, score)
  if (!place) return undefined
  const { name, book } = stored
  return { id: list, name, isBook: book !== undefined, place, pieces }
}

// Nothing for a score that is not there, or can't be read, which opening it
// then says.
export async function comingAt(address: string): Promise<Coming | undefined> {
  const { id, list } = namedAt(address)
  try {
    const [stored, piece, song, listed] = await Promise.all([
      loadScore(id),
      loadPiece(id),
      loadSong(id),
      list === undefined ? undefined : readIn(list, id),
    ])
    const found = stored ?? song ?? piece
    if (!found) return undefined
    const { title } = found
    const coming = { title, ...(listed && { list: listed }) }
    if ('score' in found) return { ...coming, score: found.score }
    if ('song' in found) return { ...coming, song: found.song }
    return { ...coming, pages: found.pages }
  } catch {
    return undefined
  }
}
