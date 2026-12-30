import type { Instrument, Score } from '@gakufu/core'
import { useState, type ComponentType } from 'react'
import { flushSync } from 'react-dom'
import { loadPartForm } from './lazy.ts'
import { Popover } from './Popover.tsx'

const ID = 'part-as-score'

// The score a part is asked for from, the part that is meant until another is
// chosen, and the instrument, when one was named.
export type Asked = { score: Score; part: number; instrument?: Instrument }

export type PartFormProps = { asked: Asked; onMade: (id: string) => void }

// The form that is open, made anew each time by its number.
type Open = {
  asked: Asked
  number: number
  Form: ComponentType<PartFormProps>
}

// Opens the form for a score, once it is fetched: the keyboard goes to the first
// thing in it as it opens, which has to be there by then.
export function usePartAsScore() {
  const [open, setOpen] = useState<Open>()
  async function ask(asked: Asked) {
    const Form = await loadPartForm()
    flushSync(() =>
      setOpen((last) => ({ asked, number: (last?.number ?? 0) + 1, Form })),
    )
    document.getElementById(ID)?.showPopover()
  }
  return { open, ask }
}

// Asks what to take out of a score for an instrument, and makes a new score
// of it. The score it is from is never changed.
export function PartAsScore(props: {
  open: Open | undefined
  standsUnder?: string
  onMade: (id: string) => void
}) {
  const { open, standsUnder, onMade } = props
  return (
    <Popover id={ID} title="Part as a new score" standsUnder={standsUnder}>
      {open && (
        <open.Form key={open.number} asked={open.asked} onMade={onMade} />
      )}
    </Popover>
  )
}
