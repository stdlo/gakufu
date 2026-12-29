// The place in the interface: its line in Options, the popover that opens
// from there, and the small mark of a score a place has kept. What the
// popover holds is fetched when it is first opened.

import { useEffect, useState, type ComponentType } from 'react'
import { loadScore, onLibraryChange, type Stored } from './db.ts'
import { HelpAt } from './HelpAt.tsx'
import { onSynced, standingWords, usePlace } from './place.ts'
import { Opener, Popover } from './Popover.tsx'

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

function isKept(stored: Stored | undefined): boolean {
  return stored?.rev !== undefined && !stored.changed
}

// The mark of a score that the place has as it is here. With no place
// there is none.
export function KeptMark(props: { stored: Stored | undefined }) {
  const { address } = usePlace()
  if (!address || !isKept(props.stored)) return null
  return (
    <span className="kept-mark" role="img" aria-label="Kept at the place">
      ✓
    </span>
  )
}

// The same mark for the open score, read again when the score is saved and
// when the place has been told.
export function OpenKeptMark(props: { id: string }) {
  const { id } = props
  const { address } = usePlace()
  const [stored, setStored] = useState<Stored>()
  useEffect(() => {
    if (!address) return
    const read = () => void loadScore(id).then(setStored, () => undefined)
    read()
    const stopLibrary = onLibraryChange(read)
    const stopSynced = onSynced(read)
    return () => {
      stopLibrary()
      stopSynced()
    }
  }, [address, id])
  return <KeptMark stored={stored} />
}
