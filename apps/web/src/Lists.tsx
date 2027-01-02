import { useHere } from './book/useHere.tsx'
import { deleteList } from './db.ts'
import { RowLink } from './LibraryRow.tsx'
import { listAddress } from './lists.ts'
import { useMenuAtPointer, type MenuChoice } from './Menu.tsx'
import { RowMore } from './more/RowMore.tsx'
import { keepPlace } from './places.ts'
import type { ListShown } from './shelf.ts'
import type { Listed } from './stored.ts'

export function notStored(error: unknown): string {
  return (
    'The list could not be stored. ' +
    (error instanceof Error ? error.message : String(error))
  )
}

// How many scores there are and how many songs, as “2 scores · 1 song”.
export function countInWords(listed: Listed[]): string {
  const songs = listed.filter(({ song }) => song !== undefined).length
  const scores = listed.length - songs
  return [
    ...(scores > 0 || songs === 0
      ? [`${scores} ${scores === 1 ? 'score' : 'scores'}`]
      : []),
    ...(songs > 0 ? [`${songs} ${songs === 1 ? 'song' : 'songs'}`] : []),
  ].join(' · ')
}

// Deletes a list, and none of its scores.
export function deletingList(
  id: string,
  then: {
    onDeleted: (ids: string[]) => Promise<void>
    onRefused: (why: string) => void
  },
): MenuChoice {
  return {
    label: 'Delete',
    picture: 'erase',
    isApart: true,
    run: () =>
      void deleteList(id).then(
        () => then.onDeleted([id]),
        (error: unknown) => then.onRefused(notStored(error)),
      ),
  }
}

// A list in the library: a link that opens its first score to be read through,
// with its own page and deleting it in its sheet.
export function ListRow(props: {
  shown: ListShown
  time: number | undefined
  onDeleted: (ids: string[]) => Promise<void>
  onSelect: () => void
  onRefused: (why: string) => void
}) {
  const { shown, time } = props
  const { list, scores } = shown
  const { id, name } = list
  const here = useHere(
    scores.map((one) => one.id),
    async (work) => {
      try {
        await work()
      } catch (error) {
        props.onRefused(error instanceof Error ? error.message : String(error))
      }
    },
  )
  const atPointer = useMenuAtPointer()
  return (
    <li onContextMenu={atPointer.onContextMenu}>
      <RowLink
        face={{ name, address: listAddress(id, scores[0]?.id), time }}
        sign="list"
        facts={[countInWords(scores), here.where]}
        // A list is read from its start.
        onOpen={() => scores[0] && keepPlace(scores[0].id, undefined)}
      />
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
          ...here.keeping,
          ...here.removing,
          { label: 'Select', picture: 'select', run: props.onSelect },
          deletingList(id, props),
        ]}
      />
      {here.said}
    </li>
  )
}
