import { useLayoutEffect } from 'react'

// What the stylesheet is told of the whole page, as an attribute of its root:
// `data-editor` while a score, a song, or a book is open, `data-popover` while
// a popover is, `data-library` while the library or a list is the screen, and
// `data-tools` while the tools lie over it. A rule that looked for one of
// these itself, with `:has()` on the root or the body, would have the browser
// look through the whole page again at every change in it.
export type RootMark = 'editor' | 'popover' | 'library' | 'tools'

const asked = new Map<RootMark, number>()

// Marks the root until what it returns is called. Several may ask for one
// mark at a time, as a screen that opens while the one before it closes.
export function markRoot(mark: RootMark): () => void {
  const change = (by: number) => {
    const count = (asked.get(mark) ?? 0) + by
    asked.set(mark, count)
    document.documentElement.toggleAttribute(`data-${mark}`, count > 0)
  }
  change(1)
  let isAsked = true
  return () => {
    if (isAsked) change(-1)
    isAsked = false
  }
}

// Marks the root for as long as the component that calls it is on the page,
// from before the browser draws it.
export function useRootMark(mark: RootMark, isOn = true): void {
  useLayoutEffect(() => (isOn ? markRoot(mark) : undefined), [mark, isOn])
}
