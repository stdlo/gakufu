import type { ImportReport, Instrument, Score } from '@gakufu/core'
import type { Told } from '@gakufu/song'
import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { BookRow } from './BookRow.tsx'
import { PagesRow } from './book/PagesRow.tsx'
import {
  deleteForGood,
  restoreList,
  restoreScores,
  type Listed,
  type Stored,
} from './db.ts'
import { forgetDeletedList } from './deletedLists.ts'
import { readHeld, withRead, type Held } from './held.ts'
import { addressIn, type Face } from './LibraryRow.tsx'
import { ListRow } from './Lists.tsx'
import { keepOpen, openBooks } from './openBooks.ts'
import { openedTimes } from './opened.ts'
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
import { Trash } from './Trash.tsx'
import { Undo } from './Undo.tsx'

// What deleted things are called where they are spoken of together.
function named([thing, ...others]: Deleted[]): string {
  if (!thing) return 'nothing'
  if (others.length > 0) return `${others.length + 1} things`
  const { title, pieces } = thing
  return `“${title}”${pieces ? `, ${pieces} pieces` : ''}`
}

// All that the library holds, or what of it is looked for: one list, how it is
// ordered, and the trash.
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
  const { bookIds } = held
  // The ids of what was deleted last, while Undo stands for it.
  const [justDeleted, setJustDeleted] = useState<string[]>([])
  // A score that is opened leaves the library, so this is read once.
  const [opened] = useState(openedTimes)
  const [open, setOpen] = useState(openBooks)
  const rows = useRef<HTMLUListElement>(null)
  const { libraryOrder } = useSettings()
  const listAll = () => readHeld().then(onHeld)

  const { rows: shown, trash } = shelfOf(
    { ...held, opened, openBooks: open, justDeleted },
    libraryOrder,
    search,
  )

  // Shows the library as it is stored, once some of the trash was taken out of
  // it. The keyboard goes to the list where its button is gone with the trash.
  async function showTaken(): Promise<Held> {
    const left = await readHeld()
    flushSync(() => onHeld(left))
    const isLost = document.activeElement === document.body
    if (isLost && !document.querySelector('.trash')) {
      rows.current?.focus({ preventScroll: true })
    }
    return left
  }

  async function putBack(things: Deleted[]) {
    const ids = things.flatMap(({ scores }) => scores.map(({ id }) => id))
    try {
      const areThere = ids.length === 0 || (await restoreScores(ids))
      for (const { list } of things) if (list) await restoreList(list)
      await showTaken()
      if (!areThere) refuse(`Not all of ${named(things)} is kept any longer.`)
    } catch (error) {
      refuse(
        `Not put back: ${named(things)}. ` +
          (error instanceof Error ? error.message : String(error)),
      )
    }
  }

  async function forGood(things: Deleted[]) {
    const gone = things.flatMap(({ scores }) => scores)
    try {
      if (gone.length > 0) await deleteForGood(gone)
      for (const { list } of things) if (list) forgetDeletedList(list.id)
      const left = await showTaken()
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

  // Undo of one thing, where its row was.
  function undoRow(deleted: Deleted) {
    return (
      <li key={deleted.id}>
        <Undo
          what={named([deleted])}
          onUndo={() => void putBack([deleted])}
          onOver={() => setJustDeleted([])}
        />
      </li>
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
    setJustDeleted(ids)
    await listAll()
  }

  function openBook(id: string, isOpen: boolean) {
    keepOpen(id, isOpen)
    setOpen(openBooks())
  }

  const isKeptAtPlace = (listed: Listed) =>
    atPlace.kept.get(listed.id) === markOf(listed)

  function scoreRow(shown: ScoreShown, face: Face, isInBook = false) {
    const { listed } = shown
    const isKept = isKeptAtPlace(listed)
    if (!isOfNotes(listed)) {
      const row = {
        listed,
        face,
        isKept,
        onChanged: listAll,
        onDeleted: listDeleted,
      }
      return listed.song ? (
        <SongRow key={listed.id} {...row} onImported={props.onImported} />
      ) : (
        <PagesRow key={listed.id} {...row} isInBook={isInBook} />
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
    return (
      <BookRow
        key={list.id}
        book={book}
        time={time}
        canCut={bookIds.includes(list.id)}
        isKept={own.every(isKeptAtPlace)}
        onOpen={(isOpen) => openBook(list.id, isOpen)}
        onChanged={listAll}
        onDeleted={listDeleted}
        onRefused={refuse}
      >
        {book.rows.map((row) =>
          row.kind === 'deleted'
            ? undoRow(row)
            : scoreRow(row, { name: row.name, address: addressIn(row) }, true),
        )}
      </BookRow>
    )
  }

  function row(shown: Row) {
    if (shown.kind === 'deleted') return undoRow(shown)
    if (shown.kind === 'book') return bookRow(shown, shown.time)
    if (shown.kind === 'score') {
      const { name, book, time } = shown
      const address = addressIn(shown)
      return scoreRow(shown, { name, address, book: book?.name, time })
    }
    const { list, time } = shown
    return (
      <ListRow
        key={list.id}
        shown={shown}
        time={time}
        onDeleted={listDeleted}
        onRefused={refuse}
      />
    )
  }

  return (
    <>
      <ul className="rows" ref={rows} tabIndex={-1}>
        {shown.map(row)}
      </ul>
      {shown.length === 0 && (
        <p className="empty">
          {search.trim() ? 'Nothing matches.' : 'Nothing here yet.'}
        </p>
      )}
      {trash.length > 0 && (
        <Trash
          things={trash}
          onPutBack={(thing) => putBack([thing])}
          onForGood={forGood}
        />
      )}
    </>
  )
}
