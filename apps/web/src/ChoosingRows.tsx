import { useEffect, useRef, type ReactNode } from 'react'
import { Icon } from './icons.tsx'
import { factsOf, RowWords } from './LibraryRow.tsx'
import { countInWords } from './Lists.tsx'
import { idsIn, idsOf, type BookShown, type Row } from './shelf.ts'
import { useSystemBack } from './systemBack.ts'

// A box to tick. It is neither on nor off where only some of what it stands for
// is chosen.
function Tick(props: {
  isOn: boolean
  isPartly: boolean
  // The keyboard is on it as it comes.
  isFirst?: boolean
  onTick: () => void
}) {
  const { isPartly } = props
  const box = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (box.current) box.current.indeterminate = isPartly
  }, [isPartly])
  return (
    <input
      ref={box}
      type="checkbox"
      autoFocus={props.isFirst}
      checked={props.isOn}
      onChange={props.onTick}
    />
  )
}

// The rows of the library while several are chosen to be deleted: each stands
// where it was, with a box to tick in place of its sign, and a press anywhere on
// it ticks that. What is chosen is the ids of scores and of lists: a book's box
// is ticked once each of its own scores is chosen.
export function ChoosingRows(props: {
  rows: Row[]
  chosen: ReadonlySet<string>
  // The ids that the choosing began with.
  first: string[]
  // How many things are chosen, a whole book being one.
  count: number
  // How many of them no row stands for, as a search hides them.
  hidden: number
  onChoose: (chosen: ReadonlySet<string>) => void
  onOpenBook: (id: string, isOpen: boolean) => void
  onDelete: () => void
  onCancel: () => void
}) {
  const { rows, chosen, first, count, hidden, onChoose } = props
  useSystemBack(true, props.onCancel)

  // Ticks what stands for some ids.
  function tick(ids: string[]) {
    const isOn = ids.length > 0 && ids.every((id) => chosen.has(id))
    return {
      isOn,
      isPartly: !isOn && ids.some((id) => chosen.has(id)),
      onTick: () => {
        const others = [...chosen].filter((id) => !ids.includes(id))
        onChoose(new Set(isOn ? others : [...others, ...ids]))
      },
    }
  }

  function label(row: Row, words: ReactNode) {
    const ids = idsOf(row)
    return (
      <label>
        <Tick
          {...tick(ids)}
          isFirst={ids.length > 0 && ids.join() === first.join()}
        />
        {words}
      </label>
    )
  }

  function bookRow(book: BookShown, time: number | undefined) {
    const { list, isOpen, count } = book
    const { id, name } = list
    return (
      <li key={id} className="book">
        {label(
          book,
          <RowWords name={name} facts={[`${count} pieces`]} time={time} />,
        )}
        <button
          className="fold"
          aria-expanded={isOpen}
          aria-label={`Pieces of ${name}`}
          onClick={() => props.onOpenBook(id, !isOpen)}
        >
          <Icon name="fold" />
        </button>
        {isOpen && (
          <ul className="in-book">{book.rows.map((one) => row(one, true))}</ul>
        )}
      </li>
    )
  }

  function row(shown: Row, isInBook = false) {
    if (shown.kind === 'deleted') return null
    const { time } = shown
    if (shown.kind === 'book') return bookRow(shown, time)
    if (shown.kind === 'list') {
      const { list, scores } = shown
      const facts = [countInWords(scores)]
      return (
        <li key={list.id}>
          {label(
            shown,
            <RowWords name={list.name} facts={facts} time={time} />,
          )}
        </li>
      )
    }
    const { listed, name, book } = shown
    const facts = [!isInBook && book?.name, ...factsOf(listed)]
    return (
      <li key={listed.id}>
        {label(shown, <RowWords name={name} facts={facts} time={time} />)}
      </li>
    )
  }

  return (
    <div
      className="choosing"
      onKeyDown={(event) => {
        if (event.key === 'Escape') props.onCancel()
      }}
    >
      <ul className="rows">{rows.map((one) => row(one))}</ul>
      <div className="choosing-bar" role="group" aria-label="Selected">
        <label>
          <Tick {...tick(idsIn(rows))} />
          All
        </label>
        <button onClick={props.onCancel}>Cancel</button>
        <button
          className="primary"
          disabled={count === 0}
          onClick={props.onDelete}
        >
          {count === 0 ? 'Delete' : `Delete ${count}`}
          {hidden > 0 && `, ${hidden} not shown`}
        </button>
      </div>
    </div>
  )
}
