// Cutting a book into its pieces: where each starts, where it ends when that
// is not where the next one starts, and what it is called.

import type { Book, BookPage, Part } from './book.ts'

// A height on a page, in the pixels of its picture. Pages are counted from 0.
export type Place = { page: number; y: number }

export type Cut = {
  start: Place
  // Where it ends, unless at the next one's start or the book's end.
  end?: Place
  // Its title, once one is typed: until then it is numbered.
  title?: string
}

// A cut that is a score of its own, with that score's id.
export type KeptCut = Cut & { id: string }

type Pages = Pick<BookPage, 'height'>[]

function compared(one: Place, other: Place): number {
  return one.page - other.page || one.y - other.y
}

// The foot of a page is the same place as the top of the next.
function plain({ page, y }: Place, pages: Pages): Place {
  const height = pages[page]?.height ?? 0
  return y >= height && page + 1 < pages.length
    ? { page: page + 1, y: 0 }
    : { page, y }
}

export function inOrder<One extends Cut>(cuts: One[]): One[] {
  return cuts.toSorted((a, b) => compared(a.start, b.start))
}

// The parts of the pages between two places.
function between(start: Place, end: Place, pages: Pages): Part[] {
  return pages
    .map(({ height }, page) => ({
      page,
      top: page === start.page ? start.y : 0,
      bottom: page === end.page ? Math.min(end.y, height) : height,
    }))
    .slice(start.page, end.page + 1)
    .filter(({ top, bottom }) => bottom > top)
}

// The parts of each cut, in order. One goes on to the next one's start, or to
// where it ends if that comes first.
export function partsOfCuts(cuts: Cut[], pages: Pages): Part[][] {
  const last = pages.length - 1
  const foot = { page: last, y: pages[last]?.height ?? 0 }
  return cuts.map(({ start, end }, index) => {
    const next = cuts[index + 1]?.start ?? foot
    const until = end && compared(end, next) < 0 ? end : next
    return between(start, until, pages)
  })
}

// The cuts that pieces of a book were made by, in order.
export function cutsFrom(
  pieces: { id: string; title?: string; parts: Part[] }[],
  pages: Pages,
): KeptCut[] {
  const cuts = inOrder(
    pieces.flatMap(({ id, title, parts }): KeptCut[] => {
      const [first] = parts
      const last = parts.at(-1)
      if (!first || !last) return []
      return [
        {
          id,
          ...(title !== undefined && { title }),
          start: { page: first.page, y: first.top },
          end: plain({ page: last.page, y: last.bottom }, pages),
        },
      ]
    }),
  )
  const last = pages.length - 1
  const foot = { page: last, y: pages[last]?.height ?? 0 }
  return cuts.map(({ end, ...cut }, index) => {
    const next = cuts[index + 1]?.start ?? foot
    const isSaid = end && compared(end, plain(next, pages)) < 0
    return isSaid ? { ...cut, end } : cut
  })
}

const LAST_NUMBER = /\d+(?!.*\d)/

// What each cut is called: what was typed for it, or the book's name and a
// number, which counts on from the last number before it.
export function titlesOf(cuts: Cut[], book: string): string[] {
  let count = 0
  return cuts.map(({ title }) => {
    if (title === undefined) {
      count += 1
      return [book.trim(), `No. ${count}`].filter(Boolean).join(', ')
    }
    const [number] = LAST_NUMBER.exec(title) ?? []
    count = number === undefined ? count : Number(number)
    return title
  })
}

// Whether a piece is all of a book, and so none that was cut from it.
export function isWhole(
  parts: Part[],
  { pages }: Pick<Book, 'pages'>,
): boolean {
  return (
    parts.length === pages.length &&
    parts.every(
      ({ page, top, bottom }, index) =>
        page === index && top <= 0 && bottom >= (pages[page]?.height ?? 0),
    )
  )
}

// How far over what was pressed the paper between two lines is looked for, and
// how high it must be, as shares of the page's height.
const REACH = 0.09
const LEAST_GAP = 0.004

// Where to cut for something that starts where the page was pressed: in the
// empty paper over it, so that no line of music is cut through. `isEmpty` says
// of each row of the page, from its top, whether nothing is on it. Where all
// that is over it is empty, that is the page's own top, and where there is no
// empty paper near, the place that was pressed. Rows are counted in both.
export function cutOver(isEmpty: boolean[], pressed: number): number {
  const least = Math.max(1, Math.round(isEmpty.length * LEAST_GAP))
  const furthest = pressed - isEmpty.length * REACH
  let foot: number | undefined
  for (let row = Math.min(pressed, isEmpty.length - 1); row >= 0; row -= 1) {
    if (isEmpty[row]) {
      foot ??= row
      continue
    }
    if (foot !== undefined && foot - row >= least) {
      return Math.round((row + 1 + foot + 1) / 2)
    }
    foot = undefined
    if (row < furthest) return pressed
  }
  return foot === undefined ? pressed : 0
}

// Where to end what goes on to where the page was pressed: in the empty paper
// under it.
export function cutUnder(isEmpty: boolean[], pressed: number): number {
  const { length } = isEmpty
  return length - cutOver(isEmpty.toReversed(), length - 1 - pressed)
}
