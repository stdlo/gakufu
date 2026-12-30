import { useState } from 'react'
import { useHere } from './book/useHere.tsx'
import { deleteList, newId, saveList, type Listed } from './db.ts'
import { DeletedRow } from './DeletedRow.tsx'
import { listAddress, newList, scoresOf, type ScoreList } from './lists.ts'
import { Menu } from './Menu.tsx'
import { Opener } from './Popover.tsx'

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

function notStored(error: unknown): string {
  return (
    'The list could not be stored. ' +
    (error instanceof Error ? error.message : String(error))
  )
}

// How many scores there are and how many songs, as “2 scores · 1 song”.
function countInWords(listed: Listed[]): string {
  const songs = listed.filter(({ song }) => song !== undefined).length
  const scores = listed.length - songs
  return [
    ...(scores > 0 || songs === 0
      ? [`${scores} ${scores === 1 ? 'score' : 'scores'}`]
      : []),
    ...(songs > 0 ? [`${songs} ${songs === 1 ? 'song' : 'songs'}`] : []),
  ].join(' · ')
}

// One list, whose pages are kept on this device, or taken off it, together.
function ListRow(props: {
  list: ScoreList
  scores: Listed[]
  onRefused: (why: string) => void
  onDelete: () => void
}) {
  const { list, scores } = props
  const [first] = scores
  const here = useHere(
    scores.flatMap(({ id, pages }) => (pages === undefined ? [] : [id])),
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
      <a href={listAddress(list.id, first?.id)}>
        <span className="title">{list.name}</span>
        <span className="detail">
          {countInWords(scores)}
          {here.standing}
        </span>
      </a>
      <Menu
        label={`More for ${list.name}`}
        items={[
          {
            label: 'Edit',
            run: () => {
              location.hash = listAddress(list.id)
            },
          },
          ...here.items,
          { label: 'Delete', run: props.onDelete },
        ]}
        onOpen={() => undefined}
      />
      {here.said}
    </li>
  )
}

// The library's lists: each a link that opens its first score to be read
// through, with its own page and deleting it in a menu. With no list there
// is nothing of them here. One deleted here can be put back until the
// library is left.
export function Lists(props: {
  lists: ScoreList[]
  library: Listed[]
  // The lists have changed, and are to be read again.
  onChanged: () => Promise<void>
  onRefused: (why: string) => void
}) {
  const { library, onChanged } = props
  const [deleted, setDeleted] = useState<ScoreList[]>([])
  // A deleted list has one row, the one it is put back from, whether or not
  // the stored lists have been read again since.
  const stored = props.lists.filter(
    (list) => !deleted.some((one) => one.id === list.id),
  )
  const lists = [...stored, ...deleted].toSorted((a, b) =>
    a.name.localeCompare(b.name),
  )

  // Changes what is stored and reads the lists again. False when the
  // browser refused, which is then said.
  async function run(work: () => Promise<void>): Promise<boolean> {
    try {
      await work()
      await onChanged()
      return true
    } catch (error) {
      props.onRefused(notStored(error))
      return false
    }
  }

  // Its row stays until the list is read back as stored.
  async function putBack(list: ScoreList) {
    if (await run(() => saveList(list))) {
      setDeleted((all) => all.filter((one) => one !== list))
    }
  }

  if (lists.length === 0) return null
  return (
    <section className="lists" aria-labelledby="lists">
      <header>
        <h2 id="lists">Lists</h2>
        {stored.length > 0 && <NewListOpener />}
      </header>
      <ul className="rows">
        {lists.map((list) => {
          if (deleted.includes(list)) {
            return (
              <DeletedRow
                key={list.id}
                title={list.name}
                isJustNow
                onUndo={() => void putBack(list)}
              />
            )
          }
          const scores = scoresOf(list, library)
          return (
            <ListRow
              key={list.id}
              list={list}
              scores={scores}
              onRefused={props.onRefused}
              onDelete={() =>
                void run(async () => {
                  await deleteList(list.id)
                  setDeleted((all) => [...all, list])
                })
              }
            />
          )
        })}
      </ul>
    </section>
  )
}
