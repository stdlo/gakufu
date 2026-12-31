// A book of pieces, cut into them once, and what has come of each. That is kept
// in the book's own folder, so that a reading that was stopped goes on from
// there.

import { existsSync } from 'node:fs'
import {
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { textThatFits } from '@gakufu/core'
import {
  namesIn,
  partsOfPieces,
  piecesFound,
  titleIn,
  type Part,
} from '@gakufu/pages'
import { sha256Of } from '@gakufu/reader/wholeFile'
import { linesOf, openBookPages, type BookPages } from './bookPages.ts'

// A PDF that is to be read, and what its book is called.
export type Pdf = { name: string; path: string }

export type Piece = {
  title: string
  parts: Part[]
  // Once it is read: how many measures it has, how many issues, and the pages of
  // the PDF, from 1, whose staves the reader did not find, where there are any.
  read?: { measures: number; issues: number; missed?: number[] }
  // Why it could not be.
  unread?: string
}

export type Book = {
  name: string
  // Where its pieces are written.
  folder: string
  // The SHA-256 of its PDF, by which another put in its place is told from it.
  sha256: string
  // What plays its lines of one staff, by the name MusicXML gives that. The
  // pages don't say it.
  oneStaffPart: string
  pieces: Piece[]
}

const KEPT = 'book.json'

// Writes a file so that it is there whole or not at all.
export async function writeWhole(path: string, text: string): Promise<void> {
  const unfinished = `${path}.part`
  await writeFile(unfinished, text)
  await rename(unfinished, path)
}

export function fileOfPiece({ folder, pieces }: Book, index: number): string {
  const digits = String(pieces.length).length
  const number = String(index + 1).padStart(digits, '0')
  const title = (pieces[index]?.title ?? '').replaceAll(/[/\\:]/g, ' ')
  return join(folder, `${number} ${title}.gakufu`)
}

// The pieces that are still to be read, by their places in the book. One whose
// file was taken away is read again.
export function piecesLeft(book: Book): number[] {
  return book.pieces.flatMap(({ read, unread }, index) => {
    const isDone = read && existsSync(fileOfPiece(book, index))
    return isDone || unread ? [] : [index]
  })
}

export async function saveBook(book: Book): Promise<void> {
  const { name: _, folder, ...kept } = book
  await writeWhole(join(folder, KEPT), JSON.stringify(kept))
}

// A book as it was kept in its folder, or nothing where none was begun there.
export async function loadBook(folder: string): Promise<Book | undefined> {
  const path = join(folder, KEPT)
  if (!existsSync(path)) return undefined
  const kept: Omit<Book, 'name' | 'folder'> = JSON.parse(
    await readFile(path, 'utf8'),
  )
  return { ...kept, name: basename(folder), folder }
}

// Every book that was begun in a folder, whichever run of the tool did it, by
// its name.
export async function booksIn(to: string): Promise<Book[]> {
  if (!existsSync(to)) return []
  const inside = await readdir(to, { withFileTypes: true })
  const names = inside
    .filter((one) => one.isDirectory())
    .map(({ name }) => name)
    .toSorted((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  const books = await Promise.all(names.map((name) => loadBook(join(to, name))))
  return books.filter((book) => book !== undefined)
}

// Finds where each piece of a book begins, by drawing every page of it once.
async function cutBook(name: string, pages: BookPages): Promise<Piece[]> {
  const found: ReturnType<typeof linesOf>[] = []
  for (let number = 1; number <= pages.count; number += 1) {
    found.push(linesOf((await pages.draw(number)).picture))
  }
  let last = 0
  const pieces = piecesFound(found, () => String((last += 1)))
  const names = namesIn(pieces)
  return partsOfPieces(pieces, found).map((parts, index) => ({
    title: textThatFits('title', titleIn(name, names[index] ?? '')),
    parts,
  }))
}

// Removes the files of a book's pieces, whose names may be others once it is cut
// again, and nothing else that is in its folder.
async function removePieces(book: Book): Promise<void> {
  for (const index of book.pieces.keys()) {
    const path = fileOfPiece(book, index)
    if (dirname(path) !== resolve(book.folder)) {
      throw new Error(`${path} is not in the book's folder`)
    }
    await rm(path, { force: true })
  }
}

// Opens a book as it was left in its folder in `to`, or cuts it into its pieces.
// `oneStaffPart` is what the music on one staff was said to be for, if it was. A
// book that was begun is read on for what it was begun for.
export async function openBook(
  { name, path }: Pdf,
  to: string,
  {
    oneStaffPart,
    say,
  }: { oneStaffPart: string | undefined; say: (line: string) => void },
): Promise<Book> {
  const folder = join(to, name)
  const sha256 = await sha256Of(path)
  const known = await loadBook(folder)
  if (known?.sha256 === sha256) {
    const begunFor = known.oneStaffPart
    if (oneStaffPart !== undefined && oneStaffPart !== begunFor) {
      say(
        `${name}: its single staves were begun as ${begunFor}, and are read on so. ` +
          'To change that, delete its folder.',
      )
    }
    return known
  }
  const pages = await openBookPages(path)
  say(`${name}: finding its pieces`)
  const pieces = await cutBook(name, pages)
  await pages.close()
  // A page doesn't say what plays a single staff, and most of these books are
  // for the piano.
  const book = {
    name,
    folder,
    sha256,
    oneStaffPart: oneStaffPart ?? 'Piano',
    pieces,
  }
  if (known) await removePieces(known)
  await mkdir(folder, { recursive: true })
  await saveBook(book)
  return book
}
