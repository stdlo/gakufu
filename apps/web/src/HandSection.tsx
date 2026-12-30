import type { ReactNode } from 'react'

// A part of the panel that shows a hand. What its marks mean is in Help.
export function HandSection(props: { title: string; children: ReactNode }) {
  return (
    <section className="neck">
      <h2>{props.title}</h2>
      {props.children}
    </section>
  )
}
