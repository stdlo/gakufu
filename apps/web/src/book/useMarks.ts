import {
  doneAgain,
  framedAround,
  NOTHING_WRITTEN,
  stepped,
  takenBack,
  type Book,
  type BookPage,
  type Changed,
  type Step,
  type Stroke,
} from '@gakufu/pages'
import { useRef, useState } from 'react'
import { loadMarks, saveStep } from './keptMarks.ts'

// What is written on the pages of a book, each step of it stored as it is
// made. `onFailed` hears that one could not be.
export function useMarks(book: string, onFailed: () => void) {
  const [writing, setWriting] = useState(NOTHING_WRITTEN)
  // As it is now, which may be later than what was last drawn.
  const now = useRef(writing)

  function keep(changed: Changed | undefined, isNew = false) {
    if (!changed) return
    now.current = changed.writing
    setWriting(changed.writing)
    saveStep(book, changed.step, isNew).catch(onFailed)
  }

  function add(step: Step) {
    keep({ writing: stepped(now.current, step), step }, true)
  }

  return {
    writing,
    strokesNow: () => now.current.strokes,
    async open() {
      const strokes = await loadMarks(book)
      now.current = { ...NOTHING_WRITTEN, strokes }
      setWriting(now.current)
      return strokes
    },
    // Reads them again, for lines that came from another device. What was done
    // here can still be taken back.
    async refresh() {
      const before = now.current
      const strokes = await loadMarks(book)
      // A line written here meanwhile may not be stored yet.
      if (now.current !== before) return
      now.current = { ...before, strokes }
      setWriting(now.current)
    },
    add,
    // The last thing done on one of the pages in sight, and taken back there.
    undo: (inSight: number[]) => keep(takenBack(now.current, inSight)),
    redo: (inSight: number[]) => keep(doneAgain(now.current, inSight)),
  }
}

// The pages as they were last framed, by what was written on them then, so
// that one is made anew, and drawn anew, only when it was written on.
const framed = new WeakMap<
  readonly Stroke[],
  { page: BookPage; around: BookPage }
>()

// The book with each page shown as large as what is written on it needs.
export function framedByMarks(
  book: Book,
  strokes: ReadonlyMap<number, readonly Stroke[]>,
): Book {
  const pages = book.pages.map((page) => {
    const written = strokes.get(page.number)
    if (!written) return page
    const last = framed.get(written)
    if (last?.page === page) return last.around
    const around = framedAround(page, written)
    framed.set(written, { page, around })
    return around
  })
  return { ...book, pages }
}
