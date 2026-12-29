import type { ImportReport } from '@gakufu/core'
import { measureList } from './measures.ts'

type Item = ImportReport['items'][number]

const OUTCOMES: { outcome: Item['outcome']; heading: string }[] = [
  { outcome: 'dropped', heading: 'Left out' },
  { outcome: 'changed', heading: 'Changed' },
  { outcome: 'tidied', heading: 'Tidied' },
]

// Where to look for it: every measure of what was tidied, nothing for one
// other thing at the start, where the whole score's are, and how many there
// are when there are more.
function whereOf(item: Item, numbers: number[]): string {
  const { count, firstMeasure, measures } = item
  if (measures) return `, in ${measureList(measures, numbers)}`
  if (count === 1 && firstMeasure === 0) return ''
  const number = numbers[firstMeasure]
  const measure = number === 0 ? 'the pickup measure' : `measure ${number}`
  return count === 1
    ? `, in ${measure}`
    : `, ${count} times, first in ${measure}`
}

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
        {props.toCheck > 0 && (
          <p>
            Some of what was imported may be wrong. Each place is marked on the
            page and listed with what can be done about it.
          </p>
        )}
        {guesses.map(({ what }) => (
          <p key={what}>{what}. What was added is listed to check.</p>
        ))}
        {items.length > 0 && (
          <details>
            <summary>
              {items.length === 1 ? '1 thing' : `${items.length} things`} left
              out or changed on import.
            </summary>
            {OUTCOMES.map(({ outcome, heading }) => {
              const these = items.filter((item) => item.outcome === outcome)
              if (these.length === 0) return null
              return (
                <section key={outcome}>
                  <h2>{heading}</h2>
                  <ul>
                    {these.map((item) => (
                      <li key={item.what}>
                        {item.what}
                        {whereOf(item, props.numbers)}
                      </li>
                    ))}
                  </ul>
                </section>
              )
            })}
          </details>
        )}
      </div>
      <div className="choices">
        {props.toCheck > 0 && (
          <button onClick={props.onOpen}>{props.toCheck} to check</button>
        )}
        <button onClick={props.onClose}>Close</button>
      </div>
    </aside>
  )
}
