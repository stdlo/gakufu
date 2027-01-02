import type { ReactNode } from 'react'
import { bookAddress } from './book/address.ts'
import { useHere } from './book/useHere.tsx'
import { loadPages } from './lazy.ts'
import { addressIn, RowText } from './LibraryRow.tsx'
import { Icon } from './icons.tsx'
import { listAddress } from './lists.ts'
import { deletingList } from './Lists.tsx'
import { useMenuAtPointer } from './Menu.tsx'
import { RowMore } from './more/RowMore.tsx'
import { TURN_INTO } from './pieceItems.ts'
import { useActionsOn } from './PlainRow.tsx'
import type { BookShown } from './shelf.ts'

// A book of the library, with its pieces under it while it is open. A press on
// it opens and closes it where it stands.
export function BookRow(props: {
  book: BookShown
  time: number | undefined
  // Whether its pages are here, to be cut otherwise.
  canCut: boolean
  // Whether a place has the record of each of its scores as it is here.
  isKept: boolean
  onOpen: (isOpen: boolean) => void
  onChanged: () => Promise<void>
  // Its scores were deleted, or it alone, as the list it may be.
  onDeleted: (ids: string[]) => Promise<void>
  onSelect: () => void
  onRefused: (why: string) => void
  // The rows of its pieces.
  children: ReactNode
}) {
  const { book, canCut, onOpen } = props
  const { list, isOpen, count, own, last } = book
  const { id, name } = list
  const pieces = own.filter((one) => one.id !== list.book?.whole).length
  const { run, duplicating, selecting, deleting, said } = useActionsOn(
    own.map((one) => one.id),
    props,
    async () => {
      const { deleteSecondBook, duplicateBook } = await loadPages()
      const second = await duplicateBook(id)
      return () => deleteSecondBook(second)
    },
  )
  const ofPages = own.filter((one) => one.pages !== undefined)
  const here = useHere(
    ofPages.map((one) => one.id),
    run,
  )
  const atPointer = useMenuAtPointer()

  return (
    <li className="book" onContextMenu={atPointer.onContextMenu}>
      <details open={isOpen}>
        <summary
          onClick={(event) => {
            event.preventDefault()
            // The second click of a double click leaves it open.
            if (event.detail < 2) onOpen(!isOpen)
          }}
        >
          <RowText
            sign="book"
            name={name}
            facts={[
              `${count} pieces`,
              !isOpen && last && `at ${last.name}`,
              here.where,
            ]}
            time={props.time}
            isKept={props.isKept && (ofPages.length === 0 || here.isSynced)}
          />
          <Icon name="fold" />
        </summary>
        {isOpen && last && (
          <a className="continue" href={addressIn(last)}>
            <Icon name="right" />
            Continue at {last.name}
          </a>
        )}
        {isOpen && <ul className="in-book">{props.children}</ul>}
      </details>
      <RowMore
        ref={atPointer.menu}
        name={name}
        items={[
          {
            label: 'Edit',
            picture: 'pencil',
            run: () => {
              location.hash = listAddress(id)
            },
          },
          ...(canCut
            ? [
                {
                  label: TURN_INTO,
                  picture: 'turnInto' as const,
                  holds: [
                    {
                      label: 'Cut into pieces',
                      picture: 'split' as const,
                      run: () => {
                        location.hash = bookAddress(id)
                      },
                    },
                  ],
                },
              ]
            : []),
          { label: 'Duplicate', picture: 'copy', run: duplicating },
          ...here.keeping,
          ...here.removing,
          selecting,
          list.book?.isGuessed
            ? deletingList(id, props)
            : { ...deleting, label: `Delete ${pieces} pieces` },
        ]}
      />
      {said}
      {here.said}
    </li>
  )
}
