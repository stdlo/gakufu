import { useEffect, useState } from 'react'
import type { Listed } from './db.ts'
import type { Held } from './held.ts'

// Whether each deleted score is pages that neither this device nor the server
// has any longer, so that there is nothing to put back. It is looked up each
// time the library was read, and is undefined while it is not known of some
// pages, as when the server can't be asked.
export function useLostPages(
  held: Held,
): (listed: Listed) => boolean | undefined {
  const [known, setKnown] = useState<ReadonlyMap<string, boolean | undefined>>(
    new Map(),
  )
  useEffect(() => {
    const deletedPages = held.scores.filter(
      ({ deleted, book }) => deleted !== undefined && book !== undefined,
    )
    if (deletedPages.length === 0) return
    void import('./book/lostPages.ts')
      .then(({ whichAreLost }) => whichAreLost(deletedPages))
      .then(setKnown)
      // The next read of the library asks again.
      .catch((error: unknown) => console.error(error))
  }, [held])
  return ({ id, book }) => (book === undefined ? false : known.get(id))
}
