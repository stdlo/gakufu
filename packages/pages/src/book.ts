// A book kept as its own pages, and the scores that are pieces of it. A piece
// holds no page: it names the book and says which parts of its pages it is.

import type { Cutting } from './cuts.ts'
import type { PrintedLine, PrintedPage } from './printedLines.ts'
import type { Straightening } from './straighten.ts'

// A place on a page, or how much of it, in the pixels of the page's picture.
export type Box = { left: number; top: number; right: number; bottom: number }

// The part of a page between two heights. Pages are counted from 0.
export type Part = { page: number; top: number; bottom: number }

// With what music is on it, and where it can be cut.
export type BookPage = PrintedPage & {
  // Which page of the PDF it is, or which photo, from 1.
  number: number
  // The size of its picture, in which its parts are measured. A page that is
  // drawn from a PDF has the size it has at 300 dots an inch, or the largest a
  // canvas may have.
  width: number
  height: number
  // What of it is shown where all of the page is.
  frame: Box
  // How its cleaned picture was made, and how many bytes that takes. A page
  // without this is drawn as it came: print from a program is, and a picture
  // in colour.
  cleaned?: Cleaning & { bytes: number }
  // It is a scan or a photo that was left as it came. It is cleaned once it is
  // turned, and shown as it was.
  isPicture?: boolean
  // It is shown as it was before it was cleaned.
  asItWas?: boolean
  // Which cleaned picture it has, for one that was cleaned again.
  version?: string
}

export type Cleaning = Straightening & {
  // The box round what is on it, unless nothing is.
  content?: Box
}

export type Book = {
  id: string
  // What its pieces are numbered under, and the list of them is called.
  name: string
  // What it came as: one PDF, or a photo for each page.
  from: 'pdf' | 'photos'
  pages: BookPage[]
  // How many bytes what it came as takes.
  original: number
  // How it is being cut, once anything in that was changed, whether or not
  // scores were made of it since.
  cutting?: Cutting
}

export type PagesPiece = {
  id: string
  title: string
  composer: string
  // For one that was cut from the book: the title that gave it, and what was
  // typed for that, if anything was.
  cut?: { title: string; typed?: string }
  book: string
  // What is written on its pages is not shown.
  hidesMarks?: boolean
  // Its parts of the book's pages, in order. Without them it is all of the
  // book.
  parts?: Part[]
}

// How many bytes a book takes, with its cleaned pictures.
export function sizeOf(book: Book): number {
  return book.pages.reduce(
    (sum, { cleaned }) => sum + (cleaned?.bytes ?? 0),
    book.original,
  )
}

// The part that is all of a page.
function wholePage(page: BookPage, index: number): Part {
  return { page: index, top: 0, bottom: page.height }
}

export function partsOf(piece: PagesPiece, book: Book): Part[] {
  return piece.parts ?? book.pages.map(wholePage)
}

// The lines of music that a part has.
export function linesOn(
  { page, top, bottom }: Part,
  pages: Pick<BookPage, 'lines'>[],
): PrintedLine[] {
  const lines = pages[page]?.lines ?? []
  return lines.filter((line) => line.top >= top && line.top < bottom)
}

// How many pages some parts are on.
export function pagesUnder(parts: Part[]): number {
  return new Set(parts.map(({ page }) => page)).size
}

// What is shown of a part: no more of the page's margins than of any other
// page's, and to the frame's own edge where the part goes to the page's.
export function shownOf(part: Part, page: BookPage): Box {
  const { frame, height } = page
  return {
    left: frame.left,
    right: frame.right,
    top: part.top <= 0 ? frame.top : Math.max(part.top, frame.top),
    bottom:
      part.bottom >= height
        ? frame.bottom
        : Math.min(part.bottom, frame.bottom),
  }
}
