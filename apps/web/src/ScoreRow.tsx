import { setInstrument, type Instrument, type Score } from '@gakufu/core'
import type { Told } from '@gakufu/song'
import { useRef, useState } from 'react'
import {
  changeList,
  changeScore,
  deleteScore,
  listLists,
  loadScore,
  newId,
  saveList,
  type Change,
  type Listed,
  type Stored,
} from './db.ts'
import { rangeNotice } from './instrument.ts'
import { saveCopy } from './download.ts'
import { useHere } from './book/useHere.tsx'
import { loadSongs } from './lazy.ts'
import { useTried } from './features.ts'
import { factsOf, RowLink, signOf, type Face } from './LibraryRow.tsx'
import {
  listAddress,
  newList,
  withScore as listWith,
  type ScoreList,
} from './lists.ts'
import {
  Menu,
  useMenuAtPointer,
  type MenuChoice,
  type MenuItem,
} from './Menu.tsx'
import { duplicate } from './newScores.ts'
import { printWhenOpen } from './print.ts'
import { libraryActions, type ScoreAction } from './scoreActions.ts'
import { SharedNote } from './SharedNote.tsx'
import { prepareToShare, shareLink, type SharedAs } from './sharing.ts'

const GONE = 'It is no longer in the library.'
const UNREAD = 'It couldn’t be read from storage. Reload the page.'

const EDITED_SINCE = 'Edited since, so left as it is.'

function withInstrument(score: Score, instrument: Instrument): Score {
  const changed = setInstrument(score, 0, instrument)
  if (!changed) throw new Error(EDITED_SINCE)
  return changed
}

// One score of the library: a link that opens it, and a menu of what
// else is done with a score from here. What a choice did, or why it did
// nothing, is said in the row.
export function ScoreRow(props: {
  listed: Listed
  face: Face
  // Whether a place has the score as it is here.
  isKept: boolean
  // The library has changed, and is to be read again.
  onChanged: () => Promise<void>
  // The score was read again as it is stored now, or is no longer there.
  onRead: (stored: Stored | undefined) => Promise<void>
  onDeleted: (ids: string[]) => Promise<void>
  // Several are to be chosen, this one first.
  onSelect: () => void
  // A part of the score is to be made a new one, for the instrument it was to
  // be changed to, if it was.
  onTakePart: (score: Score, instrument?: Instrument) => Promise<void>
  // A song was made of the score, which says what it has not.
  onSongRead: (id: string, told: Told[]) => void
}) {
  const { listed, face, onChanged, onRead, onDeleted, onTakePart } = props
  const { id, instruments } = listed
  // The read of the score that began when the menu last opened. The
  // library lists the scores without reading them, and another tab may have
  // changed this one since. It begins as the menu opens and not at a choice
  // from it, since a phone may refuse a file that is not saved, and a link
  // that is not shared, within the tap that asks for it.
  const reading = useRef<Promise<Stored | undefined>>(undefined)
  const [note, setNote] = useState<{ text: string; isProblem?: boolean }>()
  // What came of the last “Share a link” and the score it was for, until
  // something else is done.
  const [shared, setShared] = useState<{ as: SharedAs; score: Score }>()
  // The last instrument change, while it can still be taken back.
  const [change, setChange] = useState<Change>()
  // The copy last made of the score, while it can still be taken back.
  const [copy, setCopy] = useState<string>()
  // The lists there were as the menu last opened, for the score to be added to.
  const [lists, setLists] = useState<ScoreList[]>([])

  // The work starts at once, within the press that asked for it.
  async function run(work: () => void | Promise<void>) {
    setNote(undefined)
    setShared(undefined)
    setCopy(undefined)
    try {
      await work()
    } catch (error) {
      setNote({
        text: error instanceof Error ? error.message : String(error),
        isProblem: true,
      })
    }
  }

  // A score that can't be changed whole is asked what to take of it.
  async function changeTo(score: Score, instrument: Instrument) {
    if (!setInstrument(score, 0, instrument)) {
      return onTakePart(score, instrument)
    }
    const made = await changeScore(id, (now) => withInstrument(now, instrument))
    if (!made) throw new Error(GONE)
    setChange(made)
    const [part] = made.after.parts
    const outOfRange = part && rangeNotice(part)
    setNote({
      text: [`Now a ${instrument} score.`, outOfRange]
        .filter(Boolean)
        .join(' '),
    })
    await onChanged()
  }

  // Puts back the score from before the change, unless it has been
  // edited since.
  async function undoChange(made: Change) {
    const wanted = JSON.stringify(made.after)
    const undone = await changeScore(id, (now) => {
      if (JSON.stringify(now) !== wanted) {
        throw new Error(EDITED_SINCE)
      }
      return made.before
    })
    if (!undone) throw new Error(GONE)
    setChange(undefined)
    await onChanged()
  }

  // The copy is listed where the library's order has it, and in a book after the
  // score.
  async function makeCopy(score: Score) {
    const id = await duplicate(score)
    setChange(undefined)
    setCopy(id)
    setNote({ text: 'Duplicated.' })
    await onChanged()
  }

  async function makeSong(score: Score) {
    const songs = await loadSongs()
    const { id, told } = await songs.makeSong(score)
    props.onSongRead(id, told)
  }

  async function removeCopy(id: string) {
    await deleteScore(id)
    await onChanged()
  }

  async function readAgain() {
    reading.current = loadScore(id)
    await onRead(await reading.current)
  }

  // Does something with the score as the menu's read finds it: at once when
  // that is done, and else when it is.
  function withScore(work: (score: Score) => void | Promise<void>) {
    return run(async () => {
      const stored = await (reading.current ?? loadScore(id)).catch(() => {
        throw new Error(UNREAD)
      })
      if (!stored) throw new Error(GONE)
      await work(stored.score)
    })
  }

  // Adds the score at the end of a list, which has it once.
  async function addTo(list: ScoreList) {
    const changed = await changeList(list.id, (now) => listWith(now, id))
    if (!changed) throw new Error(`“${list.name}” is no longer there.`)
    setNote({ text: `In “${list.name}”.` })
    await onChanged()
  }

  // Makes a list that holds the score and opens its page, where it is named.
  async function addToNew() {
    const list = listWith(newList(newId(), 'New list'), id)
    await saveList(list)
    location.hash = listAddress(list.id)
  }

  function itemOf(action: ScoreAction): MenuChoice {
    const { label, picture } = action
    switch (action.does) {
      case 'shareLink':
        return {
          label,
          picture,
          run: () =>
            withScore(async (from) => {
              const as = await shareLink(from)
              setShared(as && { as, score: from })
            }),
        }
      case 'save':
        return { label, picture, run: () => withScore(action.save) }
      case 'print':
        return { label, picture, run: () => printWhenOpen(id) }
      case 'changeTo':
        return {
          label,
          picture,
          run: () => withScore((score) => changeTo(score, action.instrument)),
        }
      case 'takePart':
        return {
          label,
          picture,
          run: () => withScore((score) => onTakePart(score)),
        }
      case 'makeSong':
        return { label, picture, run: () => withScore(makeSong) }
      case 'duplicate':
        return { label, picture, run: () => withScore(makeCopy) }
    }
  }

  const items = libraryActions(instruments).flatMap((action): MenuItem[] => {
    const { label, picture } = action
    if ('holds' in action) {
      return [{ label, picture, holds: action.holds.map(itemOf) }]
    }
    switch (action.does) {
      case 'addToList': {
        const own = lists.filter((list) => !list.book)
        const holds = [
          ...own.map((list) => ({
            label: list.name,
            picture: 'list' as const,
            run: () => run(() => addTo(list)),
          })),
          {
            label: 'New list…',
            picture: 'plus' as const,
            run: () => run(addToNew),
          },
        ]
        return [{ label, picture, holds }]
      }
      case 'select':
        return [{ label, picture, run: props.onSelect }]
      case 'delete':
        return [
          {
            label,
            picture,
            isApart: true,
            run: () =>
              run(async () => {
                await deleteScore(id)
                await onDeleted([id])
              }),
          },
        ]
      default:
        return [itemOf(action)]
    }
  })

  const isCompareOffered = useTried('compareMeasures')
  // The scan it was read from may be on this device only, or not on it.
  const here = useHere([id], run)
  const atPointer = useMenuAtPointer()

  return (
    <li onContextMenu={atPointer.onContextMenu}>
      <RowLink
        face={face}
        sign={signOf(listed)}
        facts={[...factsOf(listed, isCompareOffered), here.where]}
        isKept={props.isKept}
      />
      <Menu
        ref={atPointer.menu}
        label={`More for ${face.name}`}
        items={[...here.keeping, ...items]}
        // When the score can't be read, the menu is for it as the row lists
        // it, and a choice that needs it says that it could not be read.
        onOpen={() => {
          prepareToShare()
          void listLists().then(setLists, () => undefined)
          void readAgain().catch(() => undefined)
        }}
      />
      {here.said}
      {note && (
        <p
          className={note.isProblem ? 'row-note problem' : 'row-note'}
          role={note.isProblem ? 'alert' : 'status'}
        >
          {note.text}{' '}
          {change && !note.isProblem && (
            <button onClick={() => run(() => undoChange(change))}>Undo</button>
          )}
          {copy && (
            <button onClick={() => run(() => removeCopy(copy))}>Undo</button>
          )}
        </p>
      )}
      {shared && (
        <SharedNote
          shared={shared.as}
          onSaveCopy={() => saveCopy(shared.score)}
          onClose={() => setShared(undefined)}
        />
      )}
    </li>
  )
}
