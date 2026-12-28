import type { ImportReport } from '@gakufu/core'
import { measureList } from './measures.ts'
import { keyName } from './keyNames.ts'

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

// What an import could not take from the file as it was, in a bar over the
// score: what it added as a guess, which the score has tinted, in plain
// sight, and the rest under a line that unfolds.
export function ImportedChanges(props: {
  items: Item[]
  // Each measure's number as it is printed.
  numbers: number[]
  onClose: () => void
}) {
  const guesses = props.items.filter(({ outcome }) => outcome === 'guessed')
  const items = props.items.filter(({ outcome }) => outcome !== 'guessed')
  return (
    <aside className="report" aria-label="Import report">
      <div>
        {guesses.map(({ what }) => (
          <p key={what}>
            {what}. What was added is tinted, and “Next problem”,{' '}
            {keyName('F8')}, goes from one to the next.
          </p>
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
      <button onClick={props.onClose}>Close</button>
    </aside>
  )
}
