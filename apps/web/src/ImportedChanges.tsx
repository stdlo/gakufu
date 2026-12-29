import type { ImportReport } from '@gakufu/core'
import { HelpAt } from './HelpAt.tsx'
import { ImportedItems } from './ImportedItems.tsx'

type Item = ImportReport['items'][number]

// What came of an import, in a bar over the score: the way in to what it
// left to check, what it added as a guess, in plain sight, and under a line
// that unfolds, what it left out or changed for good, which is only to know.
export function ImportedChanges(props: {
  items: Item[]
  // Each measure's number as it is printed.
  numbers: number[]
  // Whether something is left to check and its list is not open, so that the
  // bar shows the way to it. How much is left, the top bar says.
  isWayIn: boolean
  onOpen: () => void
  onClose: () => void
}) {
  const guesses = props.items.filter(({ outcome }) => outcome === 'guessed')
  const items = props.items.filter(({ outcome }) => outcome !== 'guessed')
  return (
    <aside className="report offers" aria-label="Import report">
      <div>
        {props.isWayIn && <p>Some of what was imported may be wrong.</p>}
        {guesses.map(({ what }) => (
          <p key={what}>{what}.</p>
        ))}
        {items.length > 0 && (
          <details>
            <summary>
              {items.length === 1 ? '1 thing' : `${items.length} things`} left
              out or changed.
            </summary>
            <ImportedItems items={items} numbers={props.numbers} />
          </details>
        )}
      </div>
      <HelpAt topic="checking" />
      <div className="choices">
        {props.isWayIn && (
          <button aria-label="Show what to check" onClick={props.onOpen}>
            Show
          </button>
        )}
        <button onClick={props.onClose}>Close</button>
      </div>
    </aside>
  )
}
