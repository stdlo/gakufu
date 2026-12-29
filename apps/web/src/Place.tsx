// The place in the interface: its line in Options, the popover that opens
// from there, and the small mark of a score a place has kept. What the
// popover holds is fetched when it is first opened.

import { useEffect, useState, type ComponentType } from 'react'
import { listEntries, onLibraryChange } from './db.ts'
import { HelpAt } from './HelpAt.tsx'
import { onSynced, standingWords, usePlace } from './place.ts'
import { Opener, Popover } from './Popover.tsx'
import { isInStep } from './stored.ts'

// Where the library is kept: this browser alone, or a place as well. It
// is a line of Options and not one of its settings, which are each a choice.
export function KeptAt() {
  const place = usePlace()
  const { address } = place
  return (
    <div className="detail" data-setting="place">
      <span>Kept at</span>
      <span>
        {address
          ? [new URL(address).host, standingWords(place)]
              .filter(Boolean)
              .join(' · ')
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
    import('./place/PlacePanel.tsx').then(
      ({ PlacePanel }) => setFetched(() => PlacePanel),
      () => setProblem('It didn’t load. Check the network.'),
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

// What a place has of the library: the ids of the scores it has as they
// are here, and whether it has ever had one.
type AtPlace = { kept: ReadonlySet<string>; isUsed: boolean }
const NOTHING: AtPlace = { kept: new Set(), isUsed: false }

async function readAtPlace(): Promise<AtPlace> {
  const entries = await listEntries()
  return {
    kept: new Set(entries.filter(isInStep).map(({ stored }) => stored.id)),
    isUsed: entries.some(({ noted }) => noted?.rev !== undefined),
  }
}

// What the place has of the library, read again when a score is stored and
// when the place has been told. With no place nothing is read.
export function useAtPlace(): AtPlace {
  const { address } = usePlace()
  const [atPlace, setAtPlace] = useState(NOTHING)
  useEffect(() => {
    if (!address) return
    const read = () => void readAtPlace().then(setAtPlace, () => undefined)
    read()
    const stopLibrary = onLibraryChange(read)
    const stopSynced = onSynced(read)
    return () => {
      stopLibrary()
      stopSynced()
    }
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

// The same mark for the open score.
export function OpenKeptMark(props: { id: string }) {
  return useAtPlace().kept.has(props.id) && <KeptMark />
}
