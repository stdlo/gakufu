import type { ReadProgress } from '@gakufu/reader/page'
import { Icon } from './icons.tsx'
import { INSTRUMENT_NAMES, INSTRUMENTS } from './instrument.ts'

// Where a reading of several pieces is: their names in their order, and what
// was last told.
export type Reading = { names: string[]; progress?: ReadProgress }

function statusOf({ names, progress }: Reading): string {
  if (!progress) return 'Cutting the pages…'
  if (progress.kind === 'fetching') return 'Fetching the reader…'
  const at = `${progress.piece + 1} of ${names.length}`
  if (progress.kind === 'finding') return `Finding the staves: ${at}…`
  return `Reading ${at}: ${names[progress.piece]}…`
}

// What is set and said of all the pieces of a book: its name, which are read,
// what plays the lines of one staff, and how the reading goes.
export function BookHead(props: {
  name: string
  ticked: number
  of: number
  // Where a line of one staff is to be read, what plays it.
  instrument: string | undefined
  reading: Reading | undefined
  problem: string | undefined
  // The address of the list its scores are in, once there is one.
  list: string | undefined
  onName: (name: string) => void
  onTickAll: (isTicked: boolean) => void
  onInstrument: (instrument: string) => void
  onRead: () => void
  onCancel: () => void
}) {
  const { name, ticked, of, instrument, reading, problem } = props
  const isBusy = reading !== undefined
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
          checked={ticked === of}
          ref={(box) => {
            if (box) box.indeterminate = ticked > 0 && ticked < of
          }}
          disabled={isBusy}
          onChange={(event) => props.onTickAll(event.target.checked)}
        />
        <span>All</span>
      </label>
      {/* Two buttons, told apart by key, as in the form that reads a file. */}
      {isBusy ? (
        <button key="cancel" type="button" onClick={props.onCancel}>
          Cancel
        </button>
      ) : (
        <button
          key="read"
          type="button"
          className="primary"
          disabled={ticked === 0}
          onClick={props.onRead}
        >
          Read {ticked}
        </button>
      )}
      {instrument !== undefined && (
        <label className="one-staff">
          <span className="detail">Lines of one staff</span>
          <select
            value={instrument}
            disabled={isBusy}
            onChange={(event) => props.onInstrument(event.target.value)}
          >
            {INSTRUMENTS.map((one) => (
              <option key={one}>{INSTRUMENT_NAMES[one]}</option>
            ))}
          </select>
        </label>
      )}
      {reading && <p role="status">{statusOf(reading)}</p>}
      {reading?.progress?.kind === 'fetching' && (
        <progress
          aria-label="How much is fetched"
          value={reading.progress.share}
        />
      )}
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
