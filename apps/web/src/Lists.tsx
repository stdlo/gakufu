import { deleteList, newId, saveList } from './db.ts'
import { RowLink } from './LibraryRow.tsx'
import { listAddress, newList } from './lists.ts'
import { Menu } from './Menu.tsx'
import { Opener } from './Popover.tsx'
import type { ListShown } from './shelf.ts'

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

// A list in the library: a link that opens its first score to be read through,
// with its own page and deleting it in a menu.
export function ListRow(props: {
  shown: ListShown
  time: number | undefined
  onDeleted: () => void
  onRefused: (why: string) => void
}) {
  const { shown, time } = props
  const { list, count, first } = shown
  const { id, name } = list
  return (
    <li>
      <RowLink
        face={{ name, address: listAddress(id, first?.id), time }}
        sign="list"
        facts={[`${count} ${count === 1 ? 'score' : 'scores'}`]}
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
          {
            label: 'Delete',
            run: () =>
              void deleteList(id).then(props.onDeleted, (error: unknown) =>
                props.onRefused(notStored(error)),
              ),
          },
        ]}
        onOpen={() => undefined}
      />
    </li>
  )
}
