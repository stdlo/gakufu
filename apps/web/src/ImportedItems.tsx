import type { ImportReport } from '@gakufu/core'
import { measureList } from './measures.ts'

type Item = ImportReport['items'][number]

const OUTCOMES: { outcome: Item['outcome']; heading: string }[] = [
  { outcome: 'dropped', heading: 'Left out' },
  { outcome: 'changed', heading: 'Changed' },
  { outcome: 'tidied', heading: 'Tidied' },
  { outcome: 'guessed', heading: 'Guessed' },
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

// What an import did, under a heading for each kind of it.
export function ImportedItems(props: {
  items: Item[]
  // Each measure's number as it is printed.
  numbers: number[]
}) {
  return OUTCOMES.map(({ outcome, heading }) => {
    const these = props.items.filter((item) => item.outcome === outcome)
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
  })
}
