import type { ImportReport, Instrument, Score } from '@gakufu/core'
import type { Told } from '@gakufu/song'
import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { BookRow } from './BookRow.tsx'
import { PagesRow } from './book/PagesRow.tsx'
import {
  deleteForGood,
  restoreScores,
  saveList,
  type Listed,
  type Stored,
} from './db.ts'
import {
  AllDeletedRow,
  DeletedRow,
  forGoodId,
  useQuestions,
} from './DeletedRow.tsx'
import { readHeld, withRead, type Held } from './held.ts'
import { addressIn, type Face } from './LibraryRow.tsx'
import { ListRow, NewListOpener, notStored } from './Lists.tsx'
import type { ScoreList } from './lists.ts'
import { keepOpen, openBooks } from './openBooks.ts'
import { openedTimes } from './opened.ts'
import { OrderSelect } from './OrderSelect.tsx'
import type { useAtPlace } from './Place.tsx'
import { ScoreRow } from './ScoreRow.tsx'
import { useSettings } from './settings.ts'
import {
  shelfOf,
  type BookShown,
  type Deleted,
  type Row,
  type ScoreShown,
} from './shelf.ts'
import { SongRow } from './song/SongRow.tsx'
import { isOfNotes, markOf } from './stored.ts'

// All that the library holds, or what of it is looked for: one list, how it is
// ordered, and what was deleted, which can be put back.
export function Shelf(props: {
  held: Held
  search: string
  atPlace: ReturnType<typeof useAtPlace>
  // What the library holds was read again.
  onHeld: (held: Held) => void
  onTakePart: (score: Score, instrument?: Instrument) => Promise<void>
  // A score was made of a song, with a report of what it has not.
  onImported: (id: string, report: ImportReport) => void
  // A song was made of a score, which says what it has not.
  onSongRead: (id: string, told: Told[]) => void
  onDeleted: () => void
  onRefused: (why: string) => void
}) {
  const { held, search, atPlace, onHeld, onRefused: refuse } = props
  const { scores, lists, bookIds } = held
  // The scores and the lists deleted since the library was opened. Nothing of a
  // deleted list is stored, so it is kept here to be put back.
  const [justDeleted, setJustDeleted] = useState<string[]>([])
  const [deletedLists, setDeletedLists] = useState<ScoreList[]>([])
  // A score that is opened leaves the library, so this is read once.
  const [opened] = useState(openedTimes)
  const [open, setOpen] = useState(openBooks)
  const rows = useRef<HTMLUListElement>(null)
  const { libraryOrder } = useSettings()
  const listAll = () => readHeld().then(onHeld)

  // A deleted list has one row, the one it is put back from, whether or not the
  // stored lists have been read again since.
  const deletedList = ({ id }: ScoreList) =>
    deletedLists.find((one) => one.id === id)
  // None of the scores of a deleted list is under it, were it a book's.
  const emptied = deletedLists.map(({ id, name, scores }) => ({
    id,
    name,
    scores,
  }))
  const { rows: shown, deletedBefore } = shelfOf(
    {
      scores,
      lists: [...lists.filter((list) => !deletedList(list)), ...emptied],
      opened,
      openBooks: open,
      justDeleted,
    },
    libraryOrder,
    search,
  )
  // Every row of deleted scores there is, in the order of the rows.
  const deletedShown = [
    ...shown
      .flatMap((row) => (row.kind === 'book' && row.isOpen ? row.rows : [row]))
      .filter((row) => row.kind === 'deleted'),
    ...deletedBefore,
  ]
  const questionOf = useQuestions(
    deletedShown
      .flatMap((row) => row.scores)
      .map((listed) => `${listed.id} ${markOf(listed)}`)
      .join(),
  )

  async function restore({ title, scores }: Deleted) {
    try {
      const areThere = await restoreScores(scores.map(({ id }) => id))
      await listAll()
      if (!areThere) refuse(`“${title}” is no longer kept.`)
    } catch (error) {
      refuse(
        `“${title}” could not be put back. ` +
          (error instanceof Error ? error.message : String(error)),
      )
    }
  }

  // Its row stays until the list is read back as stored.
  async function restoreList(list: ScoreList) {
    try {
      await saveList(list)
      await listAll()
      setDeletedLists((all) => all.filter((one) => one !== list))
    } catch (error) {
      refuse(notStored(error))
    }
  }

  // The keyboard goes from the button that is gone with its row to the next
  // deleted row's, or to the one's before, or to the list where none is left.
  function focusAfter(asked: Deleted[], left: Listed[]) {
    if (document.activeElement !== document.body) return
    const at = deletedShown.findIndex(({ id }) => id === asked.at(-1)?.id)
    const others = [
      ...deletedShown.slice(at + 1),
      ...deletedShown.slice(0, at).toReversed(),
    ]
    const next = others.find(({ id }) =>
      left.some((one) => one.id === id && one.deleted !== undefined),
    )
    const button = next && document.getElementById(forGoodId(next.id))
    ;(button ?? rows.current)?.focus()
  }

  async function forGood(asked: Deleted[]) {
    const gone = asked.flatMap(({ scores }) => scores)
    try {
      await deleteForGood(gone)
      const left = await readHeld()
      flushSync(() => onHeld(left))
      focusAfter(asked, left.scores)
      const kept = left.scores.find(({ id }) =>
        gone.some((one) => one.id === id),
      )
      if (kept) {
        const did = kept.deleted === undefined ? 'put back' : 'changed'
        refuse(`“${kept.title}” was ${did} meanwhile.`)
      }
    } catch (error) {
      refuse(
        'Not deleted for good. ' +
          (error instanceof Error ? error.message : String(error)),
      )
    }
  }

  function deletedRow(deleted: Deleted, isJustNow: boolean) {
    const { id, title, pieces } = deleted
    return (
      <DeletedRow
        key={id}
        title={title}
        pieces={pieces}
        isJustNow={isJustNow}
        onUndo={() => void restore(deleted)}
        forGood={{
          ...questionOf(id),
          id: forGoodId(id),
          onYes: () => void forGood([deleted]),
        }}
      />
    )
  }

  // A score that is no longer there was deleted in another tab, or cleared
  // since: the whole list is read again, which says which.
  async function listAgain(stored: Stored | undefined) {
    if (stored) onHeld(withRead(held, stored))
    else await listAll()
  }

  async function listDeleted(ids: string[]) {
    props.onDeleted()
    setJustDeleted((all) => [...all, ...ids])
    await listAll()
  }

  function listGone(list: ScoreList) {
    setDeletedLists((all) => [...all, list])
    void listAll()
  }

  function openBook(id: string, isOpen: boolean) {
    keepOpen(id, isOpen)
    setOpen(openBooks())
  }

  function scoreRow(shown: ScoreShown, face: Face, saysPlace: boolean) {
    const { listed } = shown
    const isKept = atPlace.kept.get(listed.id) === markOf(listed)
    if (!isOfNotes(listed)) {
      const row = {
        listed,
        face,
        hasPlace: saysPlace,
        isKept,
        onChanged: listAll,
        onDeleted: listDeleted,
      }
      return listed.song ? (
        <SongRow key={listed.id} {...row} onImported={props.onImported} />
      ) : (
        <PagesRow key={listed.id} {...row} />
      )
    }
    return (
      <ScoreRow
        key={listed.id}
        listed={listed}
        face={face}
        isKept={isKept}
        onChanged={listAll}
        onRead={listAgain}
        onTakePart={props.onTakePart}
        onSongRead={props.onSongRead}
        onDeleted={listDeleted}
      />
    )
  }

  function bookRow(book: BookShown, time: number | undefined) {
    const { list, own } = book
    // Pages are kept here alone, which a book of nothing else says once.
    const isOnlyHere =
      atPlace.isUsed && own.every(({ pages }) => pages !== undefined)
    return (
      <BookRow
        key={list.id}
        book={book}
        time={time}
        canCut={bookIds.includes(list.id)}
        isOnlyHere={isOnlyHere}
        onOpen={(isOpen) => openBook(list.id, isOpen)}
        onChanged={listAll}
        onDeleted={listDeleted}
        onListDeleted={() => listGone(list)}
        onRefused={refuse}
      >
        {book.rows.map((row) =>
          row.kind === 'deleted'
            ? deletedRow(row, true)
            : scoreRow(
                row,
                { name: row.name, address: addressIn(row) },
                atPlace.isUsed && !isOnlyHere,
              ),
        )}
      </BookRow>
    )
  }

  function row(shown: Row) {
    if (shown.kind === 'deleted') return deletedRow(shown, true)
    if (shown.kind === 'book') return bookRow(shown, shown.time)
    if (shown.kind === 'score') {
      const { name, book, time } = shown
      const address = addressIn(shown)
      return scoreRow(
        shown,
        { name, address, book: book?.name, time },
        atPlace.isUsed,
      )
    }
    const { list, time } = shown
    const deleted = deletedList(list)
    if (deleted) {
      return (
        <DeletedRow
          key={list.id}
          title={list.name}
          isJustNow
          onUndo={() => void restoreList(deleted)}
        />
      )
    }
    return (
      <ListRow
        key={list.id}
        shown={shown}
        time={time}
        onDeleted={() => listGone(list)}
        onRefused={refuse}
      />
    )
  }

  const hasLists = lists.some((list) => !list.book)

  return (
    <>
      {(scores.length > 1 || hasLists) && (
        <div className="order">
          {hasLists && <NewListOpener />}
          {scores.length > 1 && <OrderSelect />}
        </div>
      )}
      <ul className="rows" ref={rows} tabIndex={-1}>
        {shown.map(row)}
      </ul>
      {shown.length === 0 && (
        <p className="empty">
          {search.trim() ? 'Nothing matches.' : 'Nothing here yet.'}
        </p>
      )}
      {(deletedBefore.length > 0 || deletedShown.length > 1) && (
        <section className="deleted" aria-labelledby="deleted">
          <h2 id="deleted">Deleted</h2>
          <p>Each can be put back for two days.</p>
          <ul className="rows">
            {deletedBefore.map((deleted) => deletedRow(deleted, false))}
            {deletedShown.length > 1 && (
              <AllDeletedRow
                count={deletedShown.flatMap((row) => row.scores).length}
                forGood={{
                  ...questionOf('all'),
                  onYes: () => void forGood(deletedShown),
                }}
              />
            )}
          </ul>
        </section>
      )}
    </>
  )
}
