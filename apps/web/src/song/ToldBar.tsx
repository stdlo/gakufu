import type { Told } from '@gakufu/song'

// How often it was so, and where to look for it in the text that was read.
function whereOf({ count, line }: Told): string {
  if (count === 1) return line === undefined ? '' : `, in line ${line}`
  const first = line === undefined ? '' : `, first in line ${line}`
  return `, ${count} times${first}`
}

export function ToldItems({ told }: { told: Told[] }) {
  return (
    <ul>
      {told.map((one) => (
        <li key={one.what}>
          {one.what}
          {whereOf(one)}
        </li>
      ))}
    </ul>
  )
}

// What of a song was left out, guessed, or left as it was, in one line that
// unfolds, until it is closed.
export function ToldBar(props: {
  // What it is about, as “left out or changed”.
  about: string
  told: Told[]
  onClose: () => void
}) {
  const { told } = props
  const count = told.length === 1 ? '1 thing' : `${told.length} things`
  return (
    <aside className="report" aria-label="What was read">
      <details>
        <summary>
          {count} {props.about}
        </summary>
        <ToldItems told={told} />
      </details>
      <button onClick={props.onClose}>Close</button>
    </aside>
  )
}
