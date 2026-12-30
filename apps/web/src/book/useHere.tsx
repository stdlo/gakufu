import { useEffect, useState } from 'react'
import { loadStanding } from '../lazy.ts'
import type { MenuItem } from '../Menu.tsx'
import { KeptMark, readAsKept } from '../Place.tsx'
import { usePlace } from '../place.ts'
import type { PagesStanding } from './standing.ts'

// How some scores that are pages stand with the server and with this device,
// and what is done about that from a menu: fetching all of their pages, ahead of
// a lesson, or taking them off this device and nowhere else. Nothing is read or
// said without syncing. `run` does the work and says what went wrong with it.
export function useHere(
  ids: string[],
  run: (work: () => Promise<void>) => Promise<void>,
) {
  const { address } = usePlace()
  const [read, setRead] = useState<PagesStanding>()
  const [isFetching, setFetching] = useState(false)
  // One text for the same scores, by which they are read anew.
  const key = JSON.stringify(ids)
  useEffect(() => {
    if (!address || key === '[]') return
    return readAsKept(() => {
      loadStanding()
        .then(({ standingOf }) => standingOf(JSON.parse(key)))
        .then(setRead, () => undefined)
    })
  }, [address, key])
  const standing = address ? read : undefined

  async function keep() {
    setFetching(true)
    try {
      await (await loadStanding()).keepAllHere(ids)
    } finally {
      setFetching(false)
    }
  }

  if (!standing) return { items: [] }
  const { here, of, held, isSynced, where } = standing
  const items: MenuItem[] = [
    ...(here < of
      ? [{ label: 'Keep on this device', run: () => void run(keep) }]
      : []),
    ...(here > 0 && !held
      ? [
          {
            label: 'Remove from this device',
            run: () =>
              void run(async () => (await loadStanding()).removeAllHere(ids)),
          },
        ]
      : []),
  ]
  const why = isFetching ? `Fetching pages: ${here} of ${of}.` : standing.why
  return {
    items,
    standing: (
      <>
        {isSynced && <KeptMark />}
        {where && ` · ${where}`}
      </>
    ),
    said: why && (
      <p className="row-note" role="status">
        {why}
      </p>
    ),
  }
}
