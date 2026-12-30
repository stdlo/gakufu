import type { ReactNode } from 'react'
import { Icon } from '../icons.tsx'

// What is set and said of all the pieces of a book: its name, which are made
// scores, and what makes them.
export function CutHead(props: {
  name: string
  // What is done with those that are ticked: “Keep” or “Read”.
  does: string
  ticked: number
  // How many “All” ticks: a piece that was read is not among them.
  of: number
  // The pieces are being made scores, and nothing can be changed.
  isBusy: boolean
  problem: string | undefined
  // The address of the list its scores are in, once there is one.
  list: string | undefined
  // What is asked or said of the reading.
  children: ReactNode
  onName: (name: string) => void
  onTickAll: (isTicked: boolean) => void
  onMake: () => void
  // Nothing where making them can't be cancelled.
  onCancel: (() => void) | undefined
}) {
  const { name, ticked, of, isBusy, problem } = props
  return (
    <header>
      <a
        className="tool"
        href="#/"
        aria-label="Back to the library"
        title="Library"
      >
        <Icon name="back" />
      </a>
      <input
        className="book-name"
        aria-label="Name of the book"
        defaultValue={name}
        maxLength={80}
        autoComplete="off"
        disabled={isBusy}
        onBlur={(event) => {
          const typed = event.target.value.trim()
          if (typed) props.onName(typed)
          else event.target.value = name
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
        }}
      />
      <label className="tick">
        <input
          type="checkbox"
          checked={ticked > 0 && ticked >= of}
          ref={(box) => {
            if (box) box.indeterminate = ticked > 0 && ticked < of
          }}
          disabled={isBusy || of === 0}
          onChange={(event) => props.onTickAll(event.target.checked)}
        />
        <span>All</span>
      </label>
      {/* Two buttons, told apart by key, as in the form that reads a file. */}
      {isBusy && props.onCancel ? (
        <button
          key="cancel"
          type="button"
          // The second click of a double click on “Read” falls on it.
          onClick={(event) => {
            if (event.detail <= 1) props.onCancel?.()
          }}
        >
          Cancel
        </button>
      ) : (
        <button
          key="make"
          type="button"
          className="primary"
          disabled={isBusy || ticked === 0}
          onClick={props.onMake}
        >
          {props.does} {ticked}
        </button>
      )}
      {props.children}
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      {props.list !== undefined && !isBusy && (
        <a href={props.list}>Open the list</a>
      )}
    </header>
  )
}
