import type { Named } from './db.ts'
import { Icon } from './icons.tsx'
import type { Back } from './BackLink.tsx'
import { keepFocus } from './keepFocus.ts'
import { listAddress, nameIn, type Place } from './lists.ts'
import { keepPlace } from './places.ts'
import { Opener, Popover } from './Popover.tsx'

// The list a score is read in, and where the score is in it.
export type ReadIn = {
  id: string
  name: string
  // Whether it is a book, whose pieces stand in the library under it.
  isBook: boolean
  place: Place<Named>
  // All that is in it, in its order.
  pieces: Named[]
}

export function wayBack(list: ReadIn | undefined): Back {
  return list && !list.isBook
    ? { to: listAddress(list.id), name: list.name }
    : undefined
}

// Opens a score of the list in the place of the one that is open, so that going
// back in the browser leaves the list.
function openPiece(list: ReadIn, { id }: Named): void {
  location.replace(listAddress(list.id, id))
}

// Opens the score after the open one in its list, at its top, since a list is
// read from its start, or the one before, where it was left. False where there
// is none.
export function openNeighbour(
  list: ReadIn | undefined,
  direction: 1 | -1,
): boolean {
  const neighbour = direction === 1 ? list?.place.next : list?.place.previous
  if (!list || !neighbour) return false
  if (direction === 1) keepPlace(neighbour.id, undefined)
  openPiece(list, neighbour)
  return true
}

// The same for a turn of the page past an end of the open score: back it goes
// to the end of the one before.
export function turnToNeighbour(
  list: ReadIn | undefined,
  direction: 1 | -1,
): boolean {
  const before = list?.place.previous
  if (direction === -1 && before) keepPlace(before.id, 'end')
  return openNeighbour(list, direction)
}

// Whether a score opens for reading alone, with the bars of that: in a list, with
// a mouse. A finger has on it what it has on any score.
export function isOnlyRead(
  list: ReadIn | undefined,
  isByTouch: boolean,
): boolean {
  return list !== undefined && !list.isBook && !isByTouch
}

const PIECES = 'pieces'

// The piece that is open is in sight in a long list.
function showOpenPiece(): void {
  document
    .querySelector(`#${PIECES} [aria-current]`)
    ?.scrollIntoView({ block: 'nearest' })
}

// What a score read in a list has under it: which score it is and where in the
// list, which opens the list, between the ways to the one before and the next,
// each in a corner where a thumb is. It stays while the other bars are away. By
// touch it stands at the top with the way back, without the score's name, which
// the page has.
export function ListBar(props: {
  title: string
  list: ReadIn
  isAtTop?: boolean
}) {
  const { list, isAtTop } = props
  const { name, place } = list
  const { previous, next } = place
  return (
    <nav className={isAtTop ? 'list-steps' : 'list-bar'} aria-label={name}>
      <button
        className="tool"
        aria-label="Previous score"
        aria-description={previous?.title}
        disabled={!previous}
        onPointerDown={keepFocus}
        onClick={() => openNeighbour(list, -1)}
      >
        <Icon name="left" />
      </button>
      <Opener
        popover={PIECES}
        className="tool pieces-opener"
        onPointerDown={keepFocus}
      >
        {!isAtTop && (
          <>
            <Icon name="list" />
            <strong>{props.title}</strong>
          </>
        )}
        <span>
          {place.number} of {place.count}
        </span>
      </Opener>
      <button
        className="tool"
        aria-label="Next score"
        aria-description={next?.title}
        disabled={!next}
        onPointerDown={keepFocus}
        onClick={() => openNeighbour(list, 1)}
      >
        <Icon name="right" />
      </button>
      <Popover id={PIECES} title={name} onOpen={showOpenPiece}>
        <ol className="pieces">
          {list.pieces.map((piece, index) => (
            <li key={piece.id}>
              <button
                className="tool"
                aria-current={index + 1 === place.number || undefined}
                onClick={() => {
                  document.getElementById(PIECES)?.hidePopover()
                  if (index + 1 !== place.number) openPiece(list, piece)
                }}
              >
                <span>{index + 1}</span>
                {list.isBook ? nameIn(name, piece.title) : piece.title}
              </button>
            </li>
          ))}
        </ol>
      </Popover>
    </nav>
  )
}
