import {
  exportMidi,
  exportMusicXml,
  scoreToFile,
  setInstrument,
  type Instrument,
  type Score,
} from '@gakufu/core'
import { useState } from 'react'
import {
  changeScore,
  deleteScore,
  loadScore,
  type Change,
  type Stored,
} from './db.ts'
import { download, fileName } from './download.ts'
import { INSTRUMENT_REFUSALS, INSTRUMENTS, rangeNotice } from './instrument.ts'
import { Menu, type MenuItem } from './Menu.tsx'
import { printWhenOpen } from './print.ts'

const GONE = 'It is no longer in the library.'

// The score as it is stored now, which another tab may have changed
// since the library was read.
async function fresh(id: string): Promise<Score> {
  const stored = await loadScore(id)
  if (!stored) throw new Error(GONE)
  return stored.score
}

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
}) {
  const { stored, onChanged } = props
  const { id, score, title } = stored
  const [note, setNote] = useState<{ text: string; isProblem?: boolean }>()
  // The last instrument change, while it can still be taken back.
  const [change, setChange] = useState<Change>()

  function run(work: () => Promise<void>) {
    setNote(undefined)
    work().catch((error: unknown) =>
      setNote({
        text: error instanceof Error ? error.message : String(error),
        isProblem: true,
      }),
    )
  }

  async function changeTo(instrument: Instrument) {
    const made = await changeScore(id, (now) => withInstrument(now, instrument))
    if (!made) throw new Error(GONE)
    setChange(made)
    const [part] = made.after.parts
    setNote({
      text: (part && rangeNotice(part)) ?? `Now a ${instrument} score.`,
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

  const [only, ...others] = score.parts
  const items: MenuItem[] = [
    // A score of several parts is changed part by part, in the editor.
    ...(only && others.length === 0
      ? INSTRUMENTS.filter((name) => name !== only.instrument).map(
          (instrument) => ({
            label: `Change to ${instrument}`,
            run: () => run(() => changeTo(instrument)),
          }),
        )
      : []),
    {
      label: 'Save a copy',
      run: () =>
        run(async () => {
          const now = await fresh(id)
          download(
            `${fileName(now.title)}.gakufu`,
            scoreToFile(now),
            'application/json',
          )
        }),
    },
    {
      label: 'Export MusicXML',
      run: () =>
        run(async () => {
          const now = await fresh(id)
          download(
            `${fileName(now.title)}.musicxml`,
            exportMusicXml(now),
            'application/xml',
          )
        }),
    },
    {
      label: 'Export MIDI',
      run: () =>
        run(async () => {
          const now = await fresh(id)
          download(`${fileName(now.title)}.mid`, exportMidi(now), 'audio/midi')
        }),
    },
    {
      label: 'Export PDF',
      run: () =>
        run(async () => {
          await fresh(id)
          printWhenOpen(id)
        }),
    },
    {
      label: 'Delete',
      confirm: 'Really delete?',
      run: () =>
        run(async () => {
          await deleteScore(id)
          await onChanged()
        }),
    },
  ]

  return (
    <li>
      <a href={`#/score/${encodeURIComponent(id)}`}>
        <span className="title">{title}</span>
        <span className="detail">
          {score.parts.map((part) => part.instrument).join(', ')}
          {' · '}
          {score.measures.length} measures
          {' · '}
          {new Date(stored.updated).toLocaleDateString()}
        </span>
      </a>
      <Menu label={`More for ${title}`} items={items} />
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
    </li>
  )
}
