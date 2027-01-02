import { useId, useState, type ReactNode } from 'react'
import { FIND, FoundRows, listing, type Row } from '../FoundRows.tsx'
import { Icon } from '../icons.tsx'
import { usePointer } from '../pointer.ts'

// Something that is found, as it is listed, with what it asks for before it is
// run where it asks.
export type Listed<Thing> = {
  thing: Thing
  row: Row
  asks?: string | undefined
}

// The first line of a sheet: a field that finds what can be done by any word for
// it. What was found stands in the place of the rest of the page. What needs an
// answer asks for it in the same field.
export function Finder<Thing>(props: {
  // What is found by what is typed.
  find: (text: string) => Listed<Thing>[]
  // Runs one of them, with what was typed where it asked.
  onRun: (thing: Thing, typed: string) => void
  // The rest of the page.
  children: ReactNode
}) {
  const [text, setText] = useState('')
  const [index, setIndex] = useState(0)
  const [asking, setAsking] = useState<Listed<Thing>>()
  const isByTouch = usePointer() === 'touch'
  const list = useId()
  const isTyped = text.trim() !== ''
  const listed = isTyped && !asking ? props.find(text) : []
  const at = Math.min(index, listed.length - 1)
  const asks = asking?.asks ?? FIND

  function start(question: Listed<Thing> | undefined) {
    setAsking(question)
    setText('')
    setIndex(0)
  }

  function choose(one: Listed<Thing> | undefined) {
    if (!one) return
    if (one.asks && one !== asking) return start(one)
    props.onRun(one.thing, text)
    start(undefined)
  }

  function onKeyDown(event: React.KeyboardEvent) {
    const { key } = event
    const isBack =
      asking && (key === 'Escape' || (key === 'Backspace' && text === ''))
    if (isBack) start(undefined)
    else if (key === 'Enter') choose(asking ?? listed[at])
    else if (key === 'ArrowDown') {
      setIndex(Math.max(0, Math.min(at + 1, listed.length - 1)))
    } else if (key === 'ArrowUp') setIndex(Math.max(at - 1, 0))
    else return
    event.preventDefault()
    event.stopPropagation()
  }

  return (
    <>
      <div className="finder">
        {asking && (
          <button
            type="button"
            className="tool"
            aria-label="Back"
            onClick={() => start(undefined)}
          >
            <Icon name="back" />
          </button>
        )}
        {!asking && <Icon name="search" />}
        <input
          {...listing(list, at)}
          // A finger's keyboard would cover the sheet, so it comes up at a tap
          // on the field.
          data-waits={isByTouch || undefined}
          aria-label={asks}
          placeholder={asks}
          autoCapitalize="none"
          autoComplete="off"
          enterKeyHint="go"
          value={text}
          onKeyDown={onKeyDown}
          onChange={(event) => {
            setText(event.target.value)
            setIndex(0)
          }}
        />
      </div>
      {isTyped && !asking ? (
        <FoundRows
          id={list}
          name="Found"
          rows={listed.map(({ row }) => row)}
          chosen={at}
          onChoose={(chosen) => choose(listed[chosen])}
        />
      ) : (
        !asking && props.children
      )}
    </>
  )
}
