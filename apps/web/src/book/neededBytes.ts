// A book's bytes as the worker that draws its pages needs them. Those that are
// not on this device are asked of the page, which fetches them from the place.

import { loadBytes, type Kind } from './bookBytes.ts'

export type Wanted = { book: string; kind: Kind; number: number }

// What the page says of what it was asked for: that it is here now, or why not.
export type Brought = { wanted: Wanted; whyNot?: string }

// Thrown for what is not here and could not be fetched, with why in words.
export class NotHere extends Error {}

const keyOf = ({ book, kind, number }: Wanted) => `${book} ${kind} ${number}`

// What is being fetched, and who waits for it.
const awaited = new Map<string, ((brought: Brought) => void)[]>()
// Whoever is told that something could not be fetched. pdf.js waits for the
// parts of a PDF without end, so what asked it for a page has to hear of that.
let onNotHere: (why: NotHere) => void = () => undefined

export function hearNotHere(listener: (why: NotHere) => void): void {
  onNotHere = listener
}

export function noteBrought(brought: Brought): void {
  const key = keyOf(brought.wanted)
  const waiting = awaited.get(key) ?? []
  awaited.delete(key)
  for (const tell of waiting) tell(brought)
}

function fetched(wanted: Wanted): Promise<Brought> {
  return new Promise((resolve) => {
    const key = keyOf(wanted)
    const waiting = awaited.get(key)
    if (waiting) waiting.push(resolve)
    else {
      awaited.set(key, [resolve])
      postMessage({ kind: 'bring', wanted })
    }
  })
}

export async function neededBytes(
  book: string,
  kind: Kind,
  number: number,
): Promise<Blob> {
  const here = await loadBytes(book, kind, number)
  if (here) return here
  const { whyNot } = await fetched({ book, kind, number })
  const come = whyNot ? undefined : await loadBytes(book, kind, number)
  if (come) return come
  const why = new NotHere(whyNot ?? `The book has no ${kind} ${number}`)
  onNotHere(why)
  throw why
}
