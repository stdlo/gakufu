import {
  exportMidi,
  exportMusicXml,
  setInstrument,
  type Instrument,
  type Score,
} from '@gakufu/core'
import { useState } from 'react'
import { changeScore, deleteScore, type Change, type Stored } from './db.ts'
import { download, fileName, saveCopy } from './download.ts'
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
  stored: Stored
  // The library has changed, and is to be read again.
  onChanged: () => Promise<void>
  onDeleted: () => Promise<void>
}) {
  const { stored, onChanged, onDeleted } = props
  const { id, score, title } = stored
  const [note, setNote] = useState<{ text: string; isProblem?: boolean }>()
  // What came of the last “Share a link”, until something else is done.
  const [sharedAs, setSharedAs] = useState<SharedAs>()
  // The last instrument change, while it can still be taken back.
  const [change, setChange] = useState<Change>()

  // The work starts at once, within the press that asked for it.
  async function run(work: () => void | Promise<void>) {
    setNote(undefined)
    setSharedAs(undefined)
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
        throw new Error('It has been edited since, so it was left as it is.')
      }
      return made.before
    })
    if (!undone) throw new Error(GONE)
    setChange(undefined)
    await onChanged()
  }

  const items: MenuItem[] = libraryActions(score).map((action) => {
    const { label } = action
    switch (action.does) {
      case 'shareLink':
        return {
          label,
          run: () => run(async () => setSharedAs(await shareLink(score))),
        }
      case 'saveCopy':
        return { label, run: () => run(() => saveCopy(score)) }
      case 'exportMusicXml':
        return {
          label,
          run: () =>
            run(() =>
              download(
                `${fileName(title)}.musicxml`,
                exportMusicXml(score),
                'application/xml',
              ),
            ),
        }
      case 'exportMidi':
        return {
          label,
          run: () =>
            run(() =>
              download(
                `${fileName(title)}.mid`,
                exportMidi(score),
                'audio/midi',
              ),
            ),
        }
      case 'exportPdf':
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
          {score.parts
            .map((part) => INSTRUMENT_NAMES[part.instrument])
            .join(', ')}
          {' · '}
          {score.measures.length}{' '}
          {score.measures.length === 1 ? 'measure' : 'measures'}
          {' · '}
          {new Date(stored.updated).toLocaleDateString()}
        </span>
      </a>
      <Menu
        label={`More for ${title}`}
        items={items}
        // Another tab may have changed the score since the library was read.
        // It is read again here and not at an export, since a phone may
        // refuse a file that is not saved within the tap that asks for it.
        // When it can't be read, the menu is for the score as the row has it.
        onOpen={() => {
          prepareToShare()
          void onChanged().catch(() => undefined)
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
      {sharedAs && (
        <SharedNote
          shared={sharedAs}
          score={score}
          onClose={() => setSharedAs(undefined)}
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
