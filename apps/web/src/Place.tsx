// The place in the interface: its line in Options, the popover that opens
// from there, and the small mark of a score a place has kept. What the
// popover holds is fetched when it is first opened.

import { useEffect, useState, type ComponentType } from 'react'
import { listEntries, loadEntry, onLibraryChange } from './db.ts'
import { HelpAt } from './HelpAt.tsx'
import { loadPlacePanel } from './lazy.ts'
import { onSynced, usePlace } from './place.ts'
import { Opener, Popover } from './Popover.tsx'
import { isKeptAtPlace, markOf } from './stored.ts'

// Where the library is kept: this browser alone, or a place as well. It
// is a line of Options and not one of its settings, which are each a choice.
export function KeptAt() {
  const { address, says } = usePlace()
  return (
    <div className="detail" data-setting="place">
      <span>Kept at</span>
      <span>
        {address
          ? [new URL(address).host, says].filter(Boolean).join(' · ')
          : 'This browser'}
      </span>
      <Opener popover="place">Place</Opener>
      <HelpAt topic="place" />
    </div>
  )
}

function Panel() {
  const [Fetched, setFetched] = useState<ComponentType>()
  const [problem, setProblem] = useState<string>()
  useEffect(() => {
    loadPlacePanel().then(
      (PlacePanel) => setFetched(() => PlacePanel),
      (error: unknown) =>
        setProblem(error instanceof Error ? error.message : String(error)),
    )
  }, [])
  if (Fetched) return <Fetched />
  return (
    problem && (
      <p className="problem" role="alert">
        {problem}
      </p>
    )
  )
}

export function Place(props: { standsUnder?: string }) {
  // The panel is made anew each time it opens: a step taken by mistake, or
  // the 24 words once shown, are not there the next time.
  const [timesClosed, setTimesClosed] = useState(0)
  return (
    <Popover
      id="place"
      title="Place"
      standsUnder={props.standsUnder}
      help={<HelpAt topic="place" />}
      onClose={() => setTimesClosed((times) => times + 1)}
    >
      <Panel key={timesClosed} />
    </Popover>
  )
}

// What a place has of the library: the scores it has as they are here, each
// by its id with the mark of its record then, and whether it has ever had
// one. A record written since has another mark, so what was read before it
// says nothing of it.
type AtPlace = { kept: ReadonlyMap<string, string>; isUsed: boolean }
const NOTHING: AtPlace = { kept: new Map(), isUsed: false }

async function readAtPlace(): Promise<AtPlace> {
  const entries = await listEntries()
  const kept = entries.filter(({ listed, noted }) =>
    isKeptAtPlace({ stored: listed, noted }),
  )
  return {
    kept: new Map(kept.map(({ listed }) => [listed.id, markOf(listed)])),
    isUsed: entries.some(({ noted }) => noted?.rev !== undefined),
  }
}

// Does `read` now, and again each time a score is stored or the place has
// been told of one. It returns the function that ends that.
function readAsKept(read: () => void): () => void {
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
    <span className="kept-mark" role="img" aria-label="Kept at the place">
      ✓
    </span>
  )
}

// The same mark for the open score, which alone is read for it: it is
// stored after nearly every edit.
export function OpenKeptMark(props: { id: string }) {
  const { id } = props
  const { address } = usePlace()
  const [isMarked, setMarked] = useState(false)
  useEffect(() => {
    if (!address) return
    return readAsKept(
      () =>
        void loadEntry(id).then(
          ({ listed, noted }) =>
            setMarked(isKeptAtPlace({ stored: listed, noted })),
          () => undefined,
        ),
    )
  }, [address, id])
  return address !== undefined && isMarked && <KeptMark />
}
