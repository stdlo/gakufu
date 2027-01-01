// The place in the interface: its line in Options, the popover that opens
// from there, and the small mark of a score a place has kept. What the
// popover holds is fetched when it is first opened.

import { useEffect, useState, type ComponentType } from 'react'
import { listEntries, onLibraryChange } from './db.ts'
import { loadFeaturesPanel, loadPeoplePanel, loadPlacePanel } from './lazy.ts'
import { onSynced, usePlace } from './place.ts'
import { Opener, Popover } from './Popover.tsx'
import { isBesideKept, isKeptAtPlace, markOf } from './stored.ts'

// The line of Options that turns syncing on, or says how it stands. It is
// not one of the settings, which are each a choice.
export function SyncLine() {
  const { address, says } = usePlace()
  const isOff = address === undefined
  return (
    <div className="setting sync-line" data-setting="place">
      <p>{says ?? (isOff ? 'Off.' : '')}</p>
      <Opener popover="place" label={isOff ? 'Turn on syncing' : undefined}>
        {isOff ? 'Turn on' : 'Syncing'}
      </Opener>
    </div>
  )
}

// What a popover here holds, once `load` has fetched it.
function Panel(props: { load: () => Promise<ComponentType> }) {
  const { load } = props
  const [Fetched, setFetched] = useState<ComponentType>()
  const [problem, setProblem] = useState<string>()
  useEffect(() => {
    load().then(
      (Loaded) => setFetched(() => Loaded),
      (error: unknown) =>
        setProblem(error instanceof Error ? error.message : String(error)),
    )
  }, [load])
  if (Fetched) return <Fetched />
  return (
    problem && (
      <p className="problem" role="alert">
        {problem}
      </p>
    )
  )
}

// Syncing, and what an admin of the server opens from there. Nobody else has a
// button for that, and the server gives it to nobody else. Each is made anew
// each time it opens: a step taken by mistake, or the 24 words or a code once
// shown, are not there the next time.
export function Place(props: { standsUnder?: string }) {
  const { standsUnder } = props
  return (
    <>
      <Popover
        id="place"
        title="Syncing"
        standsUnder={standsUnder}
        about="place"
        isFresh
      >
        <Panel load={loadPlacePanel} />
      </Popover>
      <Popover
        id="people"
        title="People"
        standsUnder={standsUnder}
        about="place"
        isFresh
      >
        <Panel load={loadPeoplePanel} />
      </Popover>
      <Popover
        id="features"
        title="Beta features"
        standsUnder={standsUnder}
        about="place"
        isFresh
      >
        <Panel load={loadFeaturesPanel} />
      </Popover>
    </>
  )
}

// What a place has of the library: the scores it has as they are here with the
// scans they were read from, each
// by its id with the mark of its record then, and whether it has ever had
// one. A record written since has another mark, so what was read before it
// says nothing of it.
type AtPlace = { kept: ReadonlyMap<string, string>; isUsed: boolean }
const NOTHING: AtPlace = { kept: new Map(), isUsed: false }

async function readAtPlace(): Promise<AtPlace> {
  const { entries, besides } = await listEntries()
  // A score whose scan is still to be sent is not all there.
  const unsent = new Set(
    besides
      .filter((one) => one.beside.kind === 'scan' && !isBesideKept(one))
      .map(({ beside }) => beside.of),
  )
  const kept = entries.filter(
    ({ listed, noted }) =>
      isKeptAtPlace({ stored: listed, noted }) && !unsent.has(listed.id),
  )
  return {
    kept: new Map(kept.map(({ listed }) => [listed.id, markOf(listed)])),
    isUsed: entries.some(({ noted }) => noted?.rev !== undefined),
  }
}

// Does `read` now, and again each time a score is stored or the place has
// been told of one. It returns the function that ends that.
export function readAsKept(read: () => void): () => void {
  read()
  const stopLibrary = onLibraryChange(read)
  const stopSynced = onSynced(read)
  return () => {
    stopLibrary()
    stopSynced()
  }
}

// What the place has of the library. With no place nothing is read.
export function useAtPlace(): AtPlace {
  const { address } = usePlace()
  const [atPlace, setAtPlace] = useState(NOTHING)
  useEffect(() => {
    if (!address) return
    return readAsKept(
      () => void readAtPlace().then(setAtPlace, () => undefined),
    )
  }, [address])
  return address ? atPlace : NOTHING
}

// The mark of a score that the place has as it is here.
export function KeptMark() {
  return (
    <span className="kept-mark" role="img" aria-label="Synced">
      ✓
    </span>
  )
}
