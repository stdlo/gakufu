import { setInstrument, type Instrument, type Score } from '@gakufu/core'
import { useState } from 'react'
import {
  changeScore,
  deleteScore,
  loadScore,
  type Change,
  type Listed,
  type Stored,
} from './db.ts'
import {
  INSTRUMENT_NAMES,
  INSTRUMENT_REFUSALS,
  rangeNotice,
} from './instrument.ts'
import { Menu, type MenuItem } from './Menu.tsx'
import { printWhenOpen } from './print.ts'
import { libraryActions } from './scoreActions.ts'
import { SharedNote } from './SharedNote.tsx'
import { prepareToShare, shareLink, type SharedAs } from './sharing.ts'

const GONE = 'It is no longer in the library.'

function withInstrument(score: Score, instrument: Instrument): Score {
  const changed = setInstrument(score, 0, instrument)
  if (typeof changed === 'string') throw new Error(INSTRUMENT_REFUSALS[changed])
  return changed
}

// One score of the library: a link that opens it, and a menu of what
// else is done with a score from here. What a choice did, or why it did
// nothing, is said in the row.
export function ScoreRow(props: {
  listed: Listed
  // The library has changed, and is to be read again.
  onChanged: () => Promise<void>
  // The score was read again as it is stored now, or is no longer there.
  onRead: (stored: Stored | undefined) => Promise<void>
  onDeleted: () => Promise<void>
}) {
  const { listed, onChanged, onRead, onDeleted } = props
  const { id, title, instruments } = listed
  // The score as it was stored when the menu was last opened. The library
  // lists the scores without reading them, and another tab may have changed
  // this one since. It is read as the menu opens and not at a choice from
  // it, since a phone may refuse a file that is not saved, and a link that
  // is not shared, within the tap that asks for it.
  const [score, setScore] = useState<Score>()
  const [note, setNote] = useState<{ text: string; isProblem?: boolean }>()
  // What came of the last “Share a link” and the score it was for, until
  // something else is done.
  const [shared, setShared] = useState<{ as: SharedAs; score: Score }>()
  // The last instrument change, while it can still be taken back.
  const [change, setChange] = useState<Change>()

  // The work starts at once, within the press that asked for it.
  async function run(work: () => void | Promise<void>) {
    setNote(undefined)
    setShared(undefined)
    try {
      await work()
    } catch (error) {
      setNote({
        text: error instanceof Error ? error.message : String(error),
        isProblem: true,
      })
    }
  }

  async function changeTo(instrument: Instrument) {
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
        throw new Error('Edited since, so left as it is.')
      }
      return made.before
    })
    if (!undone) throw new Error(GONE)
    setChange(undefined)
    await onChanged()
  }

  async function readAgain() {
    const stored = await loadScore(id)
    setScore(stored?.score)
    await onRead(stored)
  }

  // Does something with the score: at once when the menu's read of it is
  // done, and else after reading it here.
  function withScore(work: (score: Score) => void | Promise<void>) {
    return run(async () => {
      const from = score ?? (await loadScore(id))?.score
      if (!from) throw new Error(GONE)
      await work(from)
    })
  }

  const items: MenuItem[] = libraryActions(instruments).map((action) => {
    const { label } = action
    switch (action.does) {
      case 'shareLink':
        return {
          label,
          run: () =>
            withScore(async (from) => {
              const as = await shareLink(from)
              setShared(as && { as, score: from })
            }),
        }
      case 'save':
        return { label, run: () => withScore(action.save) }
      case 'print':
        return { label, run: () => printWhenOpen(id) }
      case 'changeTo':
        return { label, run: () => run(() => changeTo(action.instrument)) }
      case 'delete':
        return {
          label,
          run: () =>
            run(async () => {
              await deleteScore(id)
              await onDeleted()
            }),
        }
    }
  })

  return (
    <li>
      <a
        href={`#/score/${encodeURIComponent(id)}`}
        // The second click of a double click on a menu's item falls on the
        // row the menu was over.
        onClick={(event) => {
          if (event.detail > 1) event.preventDefault()
        }}
      >
        <span className="title">{title}</span>
        <span className="detail">
          {instruments.map((name) => INSTRUMENT_NAMES[name]).join(', ')}
          {' · '}
          {listed.measures} {listed.measures === 1 ? 'measure' : 'measures'}
          {' · '}
          {new Date(listed.updated).toLocaleDateString()}
        </span>
      </a>
      <Menu
        label={`More for ${title}`}
        items={items}
        // When the score can't be read, the menu is for it as the row lists
        // it, and a choice that needs it reads it again.
        onOpen={() => {
          prepareToShare()
          void readAgain().catch(() => undefined)
        }}
      />
      {note && (
        <p
          className={note.isProblem ? 'row-note problem' : 'row-note'}
          role={note.isProblem ? 'alert' : 'status'}
        >
          {note.text}{' '}
          {change && !note.isProblem && (
            <button onClick={() => run(() => undoChange(change))}>Undo</button>
          )}
        </p>
      )}
      {shared && (
        <SharedNote
          shared={shared.as}
          score={shared.score}
          onClose={() => setShared(undefined)}
        />
      )}
    </li>
  )
}

// What stands for a deleted score while it can be put back. The keyboard
// goes to Undo when it was deleted just now.
export function DeletedRow(props: {
  title: string
  isJustNow: boolean
  onUndo: () => void
}) {
  return (
    <li>
      <p className="row-note" role="status">
        Deleted “{props.title}”.{' '}
        <button autoFocus={props.isJustNow} onClick={props.onUndo}>
          Undo
        </button>
      </p>
    </li>
  )
}
