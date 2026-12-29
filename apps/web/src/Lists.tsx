import { useState } from 'react'
import { deleteList, newId, saveList, type Listed } from './db.ts'
import { HelpAt } from './HelpAt.tsx'
import { listAddress, newList, scoresOf, type ScoreList } from './lists.ts'
import { Menu } from './Menu.tsx'
import { DeletedRow } from './ScoreRow.tsx'

// The library's lists: each a link that opens its first score to be read
// through, with its own page and deleting it in a menu, and a box to name
// a new one in. A list deleted here can be put back until the library is
// left.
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
      props.onRefused(
        'The list could not be stored. ' +
          (error instanceof Error ? error.message : String(error)),
      )
      return false
    }
  }

  // Its row stays until the list is read back as stored.
  async function putBack(list: ScoreList) {
    if (await run(() => saveList(list))) {
      setDeleted((all) => all.filter((one) => one !== list))
    }
  }

  async function make(form: HTMLFormElement) {
    const name = String(new FormData(form).get('name')).trim()
    if (!name) return
    const list = newList(newId(), name)
    await saveList(list)
    // Its page is where its scores are chosen.
    location.hash = listAddress(list.id)
  }

  return (
    <section className="lists" aria-labelledby="lists">
      <h2 id="lists">
        Lists <HelpAt topic="lists" />
      </h2>
      {lists.length > 0 && (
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
            const [first] = scores
            return (
              <li key={list.id}>
                <a href={listAddress(list.id, first?.id)}>
                  <span className="title">{list.name}</span>
                  <span className="detail">
                    {scores.length} {scores.length === 1 ? 'score' : 'scores'}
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
                    {
                      label: 'Delete',
                      run: () =>
                        void run(async () => {
                          await deleteList(list.id)
                          setDeleted((all) => [...all, list])
                        }),
                    },
                  ]}
                  onOpen={() => undefined}
                />
              </li>
            )
          })}
        </ul>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void run(() => make(event.currentTarget))
        }}
      >
        <input
          name="name"
          aria-label="Name of a new list"
          placeholder="New list"
          maxLength={80}
          autoComplete="off"
        />
        <button type="submit">Make</button>
      </form>
    </section>
  )
}
