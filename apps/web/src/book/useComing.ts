import { useEffect, useEffectEvent, useState } from 'react'
import type { StoredBook } from '../db.ts'
import { onSynced } from '../place.ts'
import { loadPiece } from './books.ts'
import { keepHere, notHere } from './bringing.ts'
import { numbersOf } from './standing.ts'

// Fetches the pages of an open score that are on another device: the worker
// that draws those in sight asks for them, and the rest of the score comes
// behind them, to be there without a network from then on. It tells whether one
// in sight is still coming, or why it does not. `tries` counts up as there is
// reason to draw them again.
export function useComing(
  id: string,
  book: StoredBook | undefined,
  inSight: number[],
) {
  const [isComing, setComing] = useState(false)
  const [whyNot, setWhyNot] = useState<string>()
  const [tries, setTries] = useState(0)
  const [first] = inSight
  const isAllHere = book === undefined || (!book.isBrought && !book.wanted)

  useEffect(() => {
    if (!book || isAllHere) return
    let isOver = false
    const look = () =>
      void notHere(book, inSight).then((needs) => {
        if (!isOver) setComing(needs.length > 0)
      })
    look()
    const stop = onSynced(look)
    return () => {
      isOver = true
      stop()
    }
  }, [book, inSight, isAllHere])

  // The rest is asked for once, from the page the score was opened at.
  const isLaid = first !== undefined
  const fetchRest = useEffectEvent(async () => {
    const stored = await loadPiece(id)
    if (!book || !stored) return
    await keepHere(book.id, numbersOf(stored, book), { first })
  })
  useEffect(() => {
    // Why one in sight does not come is told by the worker that draws it.
    if (isLaid && !isAllHere) void fetchRest().catch(() => undefined)
  }, [isAllHere, isLaid, tries])

  useEffect(() => {
    const again = () => {
      setWhyNot(undefined)
      setTries((count) => count + 1)
    }
    window.addEventListener('online', again)
    return () => window.removeEventListener('online', again)
  }, [])

  return {
    isComing: isComing && whyNot === undefined,
    whyNot,
    tries,
    onNotHere: setWhyNot,
  }
}
