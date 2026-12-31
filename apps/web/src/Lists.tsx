import { useHere } from './book/useHere.tsx'
import { deleteList, newId, saveList } from './db.ts'
import { RowLink } from './LibraryRow.tsx'
import { listAddress, newList } from './lists.ts'
import { Menu, type MenuItem } from './Menu.tsx'
import { keepPlace } from './places.ts'
import { Opener } from './Popover.tsx'
import type { ListShown } from './shelf.ts'
import type { Listed } from './stored.ts'

// Opens the box a new list is named in.
export function NewListOpener() {
  return (
    <Opener popover="new-list" className="new-list">
      New list
    </Opener>
  )
}

// Names a new list. Its page, where its scores are chosen, opens then.
export function NewList(props: { onRefused: (why: string) => void }) {
  async function make(form: HTMLFormElement) {
    const name = String(new FormData(form).get('name')).trim()
    if (!name) return
    const list = newList(newId(), name)
    try {
      await saveList(list)
      location.hash = listAddress(list.id)
    } catch (error) {
      props.onRefused(notStored(error))
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        void make(event.currentTarget)
      }}
    >
      <input
        name="name"
        aria-label="Name of a new list"
        maxLength={80}
        autoComplete="off"
      />
      <button type="submit">Make</button>
    </form>
  )
}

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
): MenuItem {
  return {
    label: 'Delete',
    run: () =>
      void deleteList(id).then(
        () => then.onDeleted([id]),
        (error: unknown) => then.onRefused(notStored(error)),
      ),
  }
}

// A list in the library: a link that opens its first score to be read through,
// with its own page and deleting it in a menu.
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
  return (
    <li>
      <RowLink
        face={{ name, address: listAddress(id, scores[0]?.id), time }}
        sign="list"
        facts={[countInWords(scores), here.where]}
        // A list is read from its start.
        onOpen={() => scores[0] && keepPlace(scores[0].id, undefined)}
      />
      <Menu
        label={`More for ${name}`}
        items={[
          {
            label: 'Edit',
            run: () => {
              location.hash = listAddress(id)
            },
          },
          ...here.keeping,
          ...here.removing,
          { label: 'Select', run: props.onSelect },
          deletingList(id, props),
        ]}
        onOpen={() => undefined}
      />
      {here.said}
    </li>
  )
}
