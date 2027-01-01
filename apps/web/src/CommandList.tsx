import { useId, useLayoutEffect, useRef, useState } from 'react'
import { FoundRows, listing, type Row } from './FoundRows.tsx'
import { useLeaving } from './leaving.ts'

// Something the list has, as it is listed, with what it asks for before it is
// run where it asks.
export type Listed<Thing> = {
  thing: Thing
  row: Row
  asks?: string | undefined
}

// A list over the page of what can be run, found by typing. What needs an
// answer asks for it in the same box.
export function CommandList<Thing>(props: {
  // Its name, and what its box asks for.
  name: string
  search: string
  // What to list for what is typed: what can be run, or once something asks,
  // the answers to it.
  find: (text: string, asking: Thing | undefined) => Listed<Thing>[]
  // Runs one of them, with what was typed where it asked.
  onRun: (thing: Thing, typed: string) => void
  onClose: () => void
}) {
  const [text, setText] = useState('')
  const [index, setIndex] = useState(0)
  const [asking, setAsking] = useState<Listed<Thing>>()
  const box = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const list = useId()
  const { onClose } = props

  useLeaving(box, true, onClose, onClose)

  // As a popover it lies over whatever else is open.
  useLayoutEffect(() => {
    box.current?.showPopover()
    input.current?.focus()
  }, [])

  const listed = props.find(text, asking?.thing)
  const at = Math.min(index, listed.length - 1)

  function choose(one: Listed<Thing> | undefined) {
    if (!one) return
    if (one.asks && one !== asking) {
      setAsking(one)
      setText('')
      setIndex(0)
      input.current?.focus()
      return
    }
    props.onRun(one.thing, text)
    onClose()
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === 'Enter') {
      // The rest of the key press would go to the first button of what the
      // command opens, and press that.
      event.preventDefault()
      choose(listed[at] ?? asking)
    }
    // The list has one place for the keyboard, its text box.
    else if (event.key === 'Tab') event.preventDefault()
    else if (event.key === 'ArrowDown') {
      event.preventDefault()
      setIndex(Math.min(at + 1, listed.length - 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setIndex(Math.max(at - 1, 0))
    }
  }

  return (
    <div
      ref={box}
      className="palette"
      data-lies-over="top"
      popover="manual"
      role="dialog"
      aria-label={props.name}
      // The text box keeps the focus through a press elsewhere on the list,
      // for typing on.
      onPointerDown={(event) => {
        if (event.target !== input.current) event.preventDefault()
      }}
    >
      <input
        {...listing(list, at)}
        ref={input}
        aria-label={asking?.asks ?? props.search}
        placeholder={asking?.asks ?? props.search}
        autoComplete="off"
        enterKeyHint="go"
        value={text}
        onKeyDown={onKeyDown}
        onChange={(event) => {
          setText(event.target.value)
          setIndex(0)
        }}
      />
      <FoundRows
        id={list}
        name={props.name}
        rows={listed.map(({ row }) => row)}
        chosen={at}
        onChoose={(chosen) => choose(listed[chosen])}
      />
    </div>
  )
}
