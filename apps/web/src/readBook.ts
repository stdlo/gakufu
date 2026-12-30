// Reads the pieces a book of music was cut into, each a score of its own, and
// puts the scores together in a list.

import type { ImportReport } from '@gakufu/core'
import { cutOut, type PagePart, type PagePicture } from '@gakufu/reader/draw'
import type { ReadPages, ReadProgress } from '@gakufu/reader/page'
import { loadList, saveList } from './db.ts'
import { loadReaders } from './lazy.ts'
import { newList } from './lists.ts'
import { readInPage } from './pageReader.ts'
import { keepReport } from './keepReport.ts'
import { saveRead } from './readScore.ts'

// A piece to be read: the number of its first line in the book, and the parts
// of the pages it has, in their order.
export type Asked = { title: string; first: number; parts: PagePart[] }

// A score that was made of a piece, the piece's first line, and what its
// import left out.
export type Made = { id: string; first: number; report: ImportReport }

// The list a book's scores go in, and those that were made of it before.
export type BookList = { id: string; name: string; made: Made[] }

export type HowToRead = {
  // What plays the parts of one staff, by its name in MusicXML, where that was
  // asked.
  oneStaffPart: string | undefined
  // Nothing for a piece that is read alone.
  list: BookList | undefined
}

// What is told of a reading, each piece by its number from 0.
export type HearsOfBook = {
  onProgress: (progress: ReadProgress) => void
  onMade: (piece: number, made: Made) => void
  onUnread: (piece: number, why: string) => void
}

const NOT_KEPT = 'The browser couldn’t store it. Make room, then “Read”.'

// The pieces' parts as pages of their own.
async function pagesOf(
  pieces: Asked[],
  signal: AbortSignal,
): Promise<PagePicture[][]> {
  const cut = await cutOut(
    pieces.flatMap(({ parts }) => parts),
    signal,
  )
  let before = 0
  return pieces.map(({ parts }) => {
    const start = before
    before += parts.length
    return cut.slice(start, before)
  })
}

// Puts a score that was made of the book in its list, where its piece comes in
// the book, and gives the list with it. The list is stored with the first.
async function addTo(list: BookList, score: Made): Promise<BookList> {
  const made = [...list.made, score].toSorted((a, b) => a.first - b.first)
  const scores = made.map(({ id }) => id)
  const stored = (await loadList(list.id)) ?? newList(list.id, list.name)
  const others = stored.scores.filter((id) => !scores.includes(id))
  await saveList({ ...stored, scores: [...scores, ...others] })
  return { ...list, made }
}

// Reads the pieces one after another and saves each as soon as it is read, so
// that what stops the reading leaves those before it. Fails with a
// `ReadFailed` or a `NotFetched` where nothing can be read, and once the
// signal is aborted never settles, or fails with its reason.
export async function readBook(
  pieces: Asked[],
  how: HowToRead,
  signal: AbortSignal,
  { onProgress, onMade, onUnread }: HearsOfBook,
): Promise<void> {
  // Before the pages, which take long to read.
  await loadReaders()
  signal.throwIfAborted()
  const pages = await pagesOf(pieces, signal)
  let { list } = how

  async function save(index: number, read: ReadPages) {
    const piece = pieces[index]
    if (!piece) return
    const { title, first } = piece
    try {
      const saved = await saveRead(read, { title, isNamed: true })
      // A score whose report can't be stored is there all the same.
      await keepReport(saved.id, saved.report).catch(() => undefined)
      const made = { ...saved, first }
      if (list) list = await addTo(list, made)
      onMade(index, made)
    } catch {
      onUnread(index, NOT_KEPT)
    }
  }

  // One after another, which keeps the library in the pieces' order.
  let saved = Promise.resolve()
  await readInPage(pages, how.oneStaffPart, signal, {
    onProgress,
    onRead: (piece, read) => {
      saved = saved.then(() => save(piece, read))
    },
    onUnread,
  })
  await saved
}
