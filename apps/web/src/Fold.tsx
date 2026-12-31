import type { ReactNode } from 'react'

// Settings few people change, folded under a name. What unfolds comes into
// sight.
export function Fold(props: {
  name: string
  className?: string
  children: ReactNode
}) {
  return (
    <details
      className={props.className}
      onToggle={({ currentTarget }) =>
        currentTarget.scrollIntoView({ block: 'nearest' })
      }
    >
      <summary>{props.name}</summary>
      <div className="folded">{props.children}</div>
    </details>
  )
}
