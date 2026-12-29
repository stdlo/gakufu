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
  // How many things are left to check in the score, for as long as the bar
  // is a way in to them.
  toCheck: number
  onOpen: () => void
  onClose: () => void
}) {
  const guesses = props.items.filter(({ outcome }) => outcome === 'guessed')
  const items = props.items.filter(({ outcome }) => outcome !== 'guessed')
  return (
    <aside className="report offers" aria-label="Import report">
      <div>
        {props.toCheck > 0 && <p>Some of what was imported may be wrong.</p>}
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
        {props.toCheck > 0 && (
          <button onClick={props.onOpen}>{props.toCheck} to check</button>
        )}
        <button onClick={props.onClose}>Close</button>
      </div>
    </aside>
  )
}
