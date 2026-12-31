// A book of pieces, cut into them once, and what has come of each. That is kept
// in the book's own folder, so that a reading that was stopped goes on from
// there.

import { existsSync } from 'node:fs'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { textThatFits } from '@gakufu/core'
import {
  namesIn,
  partsOfPieces,
  piecesFound,
  titleIn,
  type Part,
} from '@gakufu/pages'
import { linesOf, type BookPages } from './bookPages.ts'

export type Piece = {
  title: string
  parts: Part[]
  // Once it is read: how many measures it has, and how many issues.
  read?: { measures: number; issues: number }
  // Why it could not be.
  unread?: string
}

export type Book = {
  name: string
  // Where its pieces are written.
  folder: string
  // How large its PDF is, by which a file put in its place is told from it.
  bytes: number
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

export async function saveBook({ folder, bytes, pieces }: Book): Promise<void> {
  await writeWhole(join(folder, KEPT), JSON.stringify({ bytes, pieces }))
}

// The pieces of a book as they were kept, or nothing where it was not begun or
// its PDF is another by now.
export async function loadPieces(
  folder: string,
  bytes: number,
): Promise<Piece[] | undefined> {
  const path = join(folder, KEPT)
  if (!existsSync(path)) return undefined
  const kept: Pick<Book, 'bytes' | 'pieces'> = JSON.parse(
    await readFile(path, 'utf8'),
  )
  return kept.bytes === bytes ? kept.pieces : undefined
}

// Finds where each piece of a book begins, by drawing every page of it once.
export async function cutBook(
  name: string,
  pages: BookPages,
): Promise<Piece[]> {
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
