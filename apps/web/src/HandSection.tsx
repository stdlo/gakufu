import type { ReactNode } from 'react'
import { HelpAt } from './HelpAt.tsx'

// A part of the panel that shows a hand, with what its marks mean one press
// away.
export function HandSection(props: { title: string; children: ReactNode }) {
  const { title, children } = props
  return (
    <section className="neck">
      <header>
        <h2>{title}</h2>
        <HelpAt topic="hands" />
      </header>
      {children}
    </section>
  )
}
