// Which parts of a book's pages stand where on each screen of a score that is
// pages, and which screen a place in it is on.

import {
  screensFor,
  shownOf,
  type Book,
  type BookPage,
  type Box,
  type Part,
  type Size,
} from '@gakufu/pages'

// A place in a score that is pages: one of its parts, and how far down it, as
// a share of its height.
export type PlaceIn = { part: number; from: number }

// Some of a page where it stands on a screen, in CSS pixels.
export type Shown = PlaceIn & {
  // Which page of the book it is, counted from 0.
  index: number
  page: BookPage
  box: Box
  at: { left: number; top: number; width: number; height: number }
}

export function shownScreens(book: Book, parts: Part[], size: Size): Shown[][] {
  const boxes = parts.flatMap((part) => {
    const page = book.pages[part.page]
    return page ? [{ index: part.page, page, box: shownOf(part, page) }] : []
  })
  const highs = boxes.map(
    ({ box }) => (box.bottom - box.top) / (box.right - box.left),
  )
  return screensFor(highs, size).map((screen) =>
    screen.flatMap(({ part, from, to, left, top, width, height }) => {
      const one = boxes[part]
      if (!one) return []
      const { box } = one
      const high = box.bottom - box.top
      const shown = {
        ...box,
        top: box.top + from * high,
        bottom: box.top + to * high,
      }
      return [
        { ...one, part, from, box: shown, at: { left, top, width, height } },
      ]
    }),
  )
}

// Which screen a place is on: the last that does not start after it.
export function screenOf(screens: Shown[][], place: PlaceIn): number {
  const found = screens.findLastIndex(([first]) => {
    if (!first) return false
    const isBefore = first.part < place.part
    return isBefore || (first.part === place.part && first.from <= place.from)
  })
  return Math.max(0, found)
}

// What is in sight of a screen that is made larger, as parts of its pages that
// stand where they are on it. `sight` is in the screen's own pixels.
export function shownIn(screen: Shown[], sight: Box): Shown[] {
  return screen.flatMap((shown) => {
    const { at, box } = shown
    const left = Math.max(at.left, sight.left)
    const top = Math.max(at.top, sight.top)
    const right = Math.min(at.left + at.width, sight.right)
    const bottom = Math.min(at.top + at.height, sight.bottom)
    if (right <= left || bottom <= top) return []
    const scale = (box.right - box.left) / at.width
    return [
      {
        ...shown,
        box: {
          left: box.left + (left - at.left) * scale,
          right: box.left + (right - at.left) * scale,
          top: box.top + (top - at.top) * scale,
          bottom: box.top + (bottom - at.top) * scale,
        },
        at: { left, top, width: right - left, height: bottom - top },
      },
    ]
  })
}
