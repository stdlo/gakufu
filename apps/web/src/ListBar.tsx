import type { Named } from './db.ts'
import { Icon } from './icons.tsx'
import { listAddress, type Place } from './lists.ts'
import { keepFocus } from './Tool.tsx'

// The list a score is read in, and where the score is in it.
export type ReadIn = {
  id: string
  name: string
  // Whether it is a book, whose pieces stand in the library under it.
  isBook: boolean
  place: Place<Named>
}

// Where the way back goes for a score read in a list: to the list, by its name.
// From any other, and from a piece of a book, it goes to the library.
export type Back = { to: string; name: string } | undefined

export function wayBack(list: ReadIn | undefined): Back {
  return list && !list.isBook
    ? { to: listAddress(list.id), name: list.name }
    : undefined
}

// What a score read in a list has under it: which score it is and where in
// the list, between the ways to the one before and the next, each in a
// corner where a thumb is. It stays while the other bars are away.
export function ListBar(props: {
  title: string
  list: ReadIn
  onOpen: (direction: 1 | -1) => void
}) {
  const { name, place } = props.list
  const { previous, next } = place
  return (
    <nav className="list-bar" aria-label={name}>
      <button
        className="tool"
        aria-label="Previous score"
        title={previous?.title}
        disabled={!previous}
        onPointerDown={keepFocus}
        onClick={() => props.onOpen(-1)}
      >
        <Icon name="left" />
      </button>
      <p>
        <strong>{props.title}</strong>
        <span>
          {place.number} of {place.count}
        </span>
      </p>
      <button
        className="tool"
        aria-label="Next score"
        title={next?.title}
        disabled={!next}
        onPointerDown={keepFocus}
        onClick={() => props.onOpen(1)}
      >
        <Icon name="right" />
      </button>
    </nav>
  )
}
