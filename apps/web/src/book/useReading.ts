import type { Book } from '@gakufu/pages'
import type { ReadProgress } from '@gakufu/reader/page'
import { useEffect, useRef, useState } from 'react'
import { useFilesRefused } from '../filesRefused.ts'
import { readPieces, type Asked, type HearsOfPieces } from './readPieces.ts'

// Where a reading of pieces is: their titles in their order, and what was last
// told.
export type Reading = { titles: string[]; progress?: ReadProgress }

// Reads pieces of a book into notes, one lot at a time. What reads them ends
// when it is cancelled, or the screen it was begun on is left.
export function useReading() {
  const [reading, setReading] = useState<Reading>()
  const stop = useRef<AbortController>(undefined)
  useEffect(() => () => stop.current?.abort(), [])
  useFilesRefused(reading && 'reading')

  function cancel() {
    stop.current?.abort()
    stop.current = undefined
    setReading(undefined)
  }

  // Resolves once every piece was read or told of as unread, with false where
  // it was cancelled before. A piece that is made after that is told of still.
  async function read(
    book: Book,
    pieces: Asked[],
    oneStaffPart: string | undefined,
    hears: Omit<HearsOfPieces, 'onProgress'>,
  ): Promise<boolean> {
    const stopped = new AbortController()
    const { signal } = stopped
    stop.current = stopped
    setReading({ titles: pieces.map(({ title }) => title) })
    try {
      await readPieces(book, pieces, oneStaffPart, signal, {
        ...hears,
        onProgress: (progress) =>
          setReading((before) => before && { ...before, progress }),
      })
      return !signal.aborted
    } catch (error) {
      if (signal.aborted) return false
      throw error
    } finally {
      if (stop.current === stopped) cancel()
    }
  }

  return { reading, read, cancel }
}
