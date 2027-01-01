import type { ImportReport, Instrument, Score } from '@gakufu/core'
import type { Told } from '@gakufu/song'
import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { BookRow } from './BookRow.tsx'
import { PagesRow } from './book/PagesRow.tsx'
import { ChoosingRows } from './ChoosingRows.tsx'
import {
  deleteForGood,
  deleteList,
  deleteThings,
  restoreList,
  restoreScores,
  type Listed,
  type Stored,
} from './db.ts'
import { forgetDeletedList } from './deletedLists.ts'
import { readHeld, withRead, type Held } from './held.ts'
import { addressIn, factsOf, signOf, type Face } from './LibraryRow.tsx'
import { ListRow } from './Lists.tsx'
import { keepOpen, openBooks } from './openBooks.ts'
import { openedTimes } from './opened.ts'
import { hasPlace, syncIntoRoom } from './place.ts'
import type { useAtPlace } from './Place.tsx'
import { ScoreRow } from './ScoreRow.tsx'
import { useSettings } from './settings.ts'
import {
  countHidden,
  idsOf,
  shelfOf,
  thingsIn,
  type BookShown,
  type Deleted,
  type Row,
  type ScoreShown,
  type Things,
} from './shelf.ts'
import { useSlidRows } from './slidRows.ts'
import { useLostPages } from './useLostPages.ts'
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

// What is said of pages that can't be put back, as they are neither here nor on
// the server.
const NOWHERE = 'Pages gone'

// What the trash shows of a thing.
function whatIs({ scores, pieces, list }: Deleted) {
  const mark = scores.map((one) => `${one.id} ${markOf(one)}`).join()
  if (list) return { sign: 'list', facts: ['List'], mark } as const
  if (pieces !== undefined) {
    return { sign: 'book', facts: [`${pieces} pieces`], mark } as const
  }
  const [only] = scores
  return only
    ? { sign: signOf(only), facts: factsOf(only), mark }
    : ({ sign: 'note', facts: [], mark } as const)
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
  // What was deleted last, while Undo stands for it: the ids of its scores and
  // of its lists. For what was chosen it is where that was done, under the rows,
  // and for one thing where that was.
  const [justDeleted, setJustDeleted] = useState<{
    ids: string[]
    wereChosen: boolean
  }>()
  // The ids that are chosen to be deleted together, and those it began with.
  const [choosing, setChoosing] = useState<{
    chosen: ReadonlySet<string>
    first: string[]
  }>()
  // A score that is opened leaves the library, so this is read once.
  const [opened] = useState(openedTimes)
  const [open, setOpen] = useState(openBooks)
  const rows = useRef<HTMLUListElement>(null)
  const { libraryOrder } = useSettings()
  const listAll = () => readHeld().then(onHeld)

  const { ids: lastIds = [], wereChosen = false } = justDeleted ?? {}
  const shelf = {
    ...held,
    opened,
    openBooks: open,
    justDeleted: wereChosen ? [] : lastIds,
  }
  const { rows: shown, trash } = shelfOf(shelf, libraryOrder, search)
  useSlidRows(rows, search)
  const arePagesLost = useLostPages(held)
  const canPutBack = (listed: Listed) => arePagesLost(listed) === false
  const chosenAndDeleted = wereChosen
    ? trash.filter(({ id }) => lastIds.includes(id))
    : []
  const endUndo = () => setJustDeleted(undefined)

  function focusRows() {
    rows.current?.focus({ preventScroll: true })
  }

  // Shows the library as it is stored, once some of the trash was taken out of
  // it. The keyboard goes to the list where its button is gone with the trash.
  async function showTaken(): Promise<Held> {
    const left = await readHeld()
    flushSync(() => onHeld(left))
    const isLost = document.activeElement === document.body
    if (isLost && !document.querySelector('.trash')) focusRows()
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
      if (gone.length > 0) {
        await deleteForGood(gone)
        syncIntoRoom()
      }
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
          onOver={endUndo}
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
    setJustDeleted({ ids, wereChosen: false })
    await listAll()
  }

  function beginChoosing(ids: string[]) {
    endUndo()
    setChoosing({ chosen: new Set(ids), first: ids })
  }

  function endChoosing() {
    flushSync(() => setChoosing(undefined))
    focusRows()
  }

  async function deleteChosen({ scores, lists }: Things) {
    props.onDeleted()
    try {
      if (scores.length > 0) await deleteThings(scores)
      for (const id of lists) await deleteList(id)
      await listAll()
      setChoosing(undefined)
      setJustDeleted({ ids: [...scores.flat(), ...lists], wereChosen: true })
    } catch (error) {
      refuse(
        'Not all is deleted. ' +
          (error instanceof Error ? error.message : String(error)),
      )
      await listAll()
    }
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
        onSelect: () => beginChoosing([listed.id]),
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
        onSelect={() => beginChoosing([listed.id])}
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
        onSelect={() => beginChoosing(idsOf(book))}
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
        onSelect={() => beginChoosing(idsOf(shown))}
        onRefused={refuse}
      />
    )
  }

  const nothing = shown.length === 0 && (
    <p className="empty">
      {search.trim() ? 'Nothing matches.' : 'Nothing here yet.'}
    </p>
  )

  if (choosing) {
    const { chosen, first } = choosing
    const things = thingsIn(chosen, shelf)
    return (
      <>
        {nothing}
        <ChoosingRows
          rows={shown}
          chosen={chosen}
          first={first}
          count={things.scores.length + things.lists.length}
          hidden={countHidden(things, shown)}
          onChoose={(ids) => setChoosing({ chosen: ids, first })}
          onOpenBook={openBook}
          onDelete={() => void deleteChosen(things)}
          onCancel={endChoosing}
        />
      </>
    )
  }

  return (
    <>
      <ul className="rows" ref={rows} tabIndex={-1}>
        {shown.map(row)}
      </ul>
      {nothing}
      {chosenAndDeleted.length > 0 && (
        <div className="choosing-bar">
          <Undo
            what={named(chosenAndDeleted)}
            onUndo={() => void putBack(chosenAndDeleted)}
            onOver={endUndo}
          />
        </div>
      )}
      {trash.length > 0 && (
        <Trash
          things={trash}
          whatIs={(thing) => {
            const isNowhere =
              thing.scores.length > 0 &&
              thing.scores.every((one) => arePagesLost(one) === true)
            const is = whatIs(thing)
            return isNowhere ? { ...is, facts: [...is.facts, NOWHERE] } : is
          }}
          canPutBack={({ scores, list }) =>
            list !== undefined || scores.some(canPutBack)
          }
          goElsewhere={(things) =>
            hasPlace() && things.some(({ scores }) => scores.length > 0)
          }
          onPutBack={(thing) =>
            putBack([{ ...thing, scores: thing.scores.filter(canPutBack) }])
          }
          onForGood={forGood}
        />
      )}
    </>
  )
}
