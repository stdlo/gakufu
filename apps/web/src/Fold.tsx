import type { ReactNode } from 'react'
import { Icon } from './icons.tsx'

// Settings few people change, in a row that opens where it stands: its name,
// what is chosen in it, and an arrow that turns as it opens. What unfolds
// comes into sight.
export function Fold(props: {
  name: string
  // What is chosen in it, said at the row's end while it is folded or not.
  chosen?: string
  className?: string
  children: ReactNode
}) {
  return (
    <details
      className={['fold', props.className].filter(Boolean).join(' ')}
      onToggle={({ currentTarget }) =>
        currentTarget.scrollIntoView({ block: 'nearest' })
      }
    >
      <summary>
        <span>{props.name}</span>
        {props.chosen && <span className="detail">{props.chosen}</span>}
        <Icon name="fold" />
      </summary>
      <div className="folded">{props.children}</div>
    </details>
  )
}
