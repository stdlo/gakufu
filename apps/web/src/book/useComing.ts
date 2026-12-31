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
  // Why pages could not be drawn, each by its own number: those in sight, and
  // those beside them, which are drawn ahead.
  const [failed, setFailed] = useState<ReadonlyMap<number, string>>(new Map())
  const [tries, setTries] = useState(0)
  const [first] = inSight
  const whyNot = inSight
    .map((number) => failed.get(number))
    .find((why) => why !== undefined)

  function again() {
    setFailed(new Map())
    setTries((count) => count + 1)
  }

  // One that failed is tried again once it is gone to, and once it has come
  // behind the others, as after the server was away.
  const onLooked = useEffectEvent((isAway: boolean, isGoneTo: boolean) => {
    setComing(isAway)
    if (whyNot !== undefined && (isGoneTo || !isAway)) again()
  })
  useEffect(() => {
    if (!book) return
    let isOver = false
    const look = (isGoneTo: boolean) =>
      void notHere(book, inSight).then((needs) => {
        if (!isOver) onLooked(needs.length > 0, isGoneTo)
      })
    look(true)
    const stop = onSynced(() => look(false))
    return () => {
      isOver = true
      stop()
    }
  }, [book, inSight])

  // The rest is asked for once, from the page the score was opened at. The device
  // that took the book has all of it but what another changed since.
  const isTakenHere = book === undefined || (!book.isBrought && !book.wanted)
  const isLaid = first !== undefined
  const fetchRest = useEffectEvent(async () => {
    const stored = await loadPiece(id)
    if (!book || !stored) return
    await keepHere(book.id, numbersOf(stored, book), { first })
  })
  useEffect(() => {
    // Why one in sight does not come is told by the worker that draws it.
    if (isLaid && !isTakenHere) void fetchRest().catch(() => undefined)
  }, [isTakenHere, isLaid, tries])

  const onOnline = useEffectEvent(again)
  useEffect(() => {
    const listener = () => onOnline()
    window.addEventListener('online', listener)
    return () => window.removeEventListener('online', listener)
  }, [])

  return {
    isComing: isComing && whyNot === undefined,
    whyNot,
    tries,
    onNotHere: (page: number, why: string) =>
      setFailed((all) => new Map(all).set(page, why)),
  }
}
