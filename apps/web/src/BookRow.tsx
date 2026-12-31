import type { ReactNode } from 'react'
import { bookAddress } from './book/address.ts'
import { ON_THIS_DEVICE } from './book/inWords.ts'
import { loadPages } from './lazy.ts'
import { addressIn, RowText } from './LibraryRow.tsx'
import { Icon } from './icons.tsx'
import { listAddress } from './lists.ts'
import { deletingList } from './Lists.tsx'
import { Menu } from './Menu.tsx'
import { useActionsOn } from './PlainRow.tsx'
import type { BookShown } from './shelf.ts'

// A book of the library, with its pieces under it while it is open. A press on
// it opens and closes it where it stands.
export function BookRow(props: {
  book: BookShown
  time: number | undefined
  // Whether its pages are here, to be cut otherwise.
  canCut: boolean
  // Whether a place keeps the library's scores, and none of this book's.
  isOnlyHere: boolean
  onOpen: (isOpen: boolean) => void
  onChanged: () => Promise<void>
  onDeleted: (ids: string[]) => Promise<void>
  // It was deleted as the list it may be, with none of its scores.
  onListDeleted: () => void
  onRefused: (why: string) => void
  // The rows of its pieces.
  children: ReactNode
}) {
  const { book, canCut, onOpen } = props
  const { list, isOpen, count, own, last } = book
  const { id, name } = list
  const pieces = own.filter((one) => one.id !== list.book?.whole).length
  const { duplicating, deleting, said } = useActionsOn(
    own.map((one) => one.id),
    props,
    async () => {
      const { deleteSecondBook, duplicateBook } = await loadPages()
      const second = await duplicateBook(id)
      return () => deleteSecondBook(second)
    },
  )

  return (
    <li className="book">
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
              props.isOnlyHere && ON_THIS_DEVICE,
            ]}
            time={props.time}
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
      <Menu
        label={`More for ${name}`}
        items={[
          {
            label: 'Edit',
            run: () => {
              location.hash = listAddress(id)
            },
          },
          ...(canCut
            ? [
                {
                  label: 'Cut into pieces',
                  run: () => {
                    location.hash = bookAddress(id)
                  },
                },
              ]
            : []),
          duplicating,
          list.book?.isGuessed
            ? deletingList(id, {
                onDeleted: props.onListDeleted,
                onRefused: props.onRefused,
              })
            : { ...deleting, label: `Delete ${pieces} pieces` },
        ]}
        onOpen={() => undefined}
      />
      {said}
    </li>
  )
}
