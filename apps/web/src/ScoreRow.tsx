import {
  exportMusicXml,
  scoreToFile,
  setInstrument,
  type Instrument,
} from '@gakufu/core'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { deleteScore, saveScore, type Stored } from './db.ts'
import { download, fileName } from './download.ts'
import { Icon } from './icons.tsx'
import { INSTRUMENT_REFUSALS, INSTRUMENTS } from './instrument.ts'

// The arrow keys go from one item of a menu to the next, round its ends.
function moveFocus(event: KeyboardEvent<HTMLDivElement>): void {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
  event.preventDefault()
  const items = [...event.currentTarget.querySelectorAll('button')]
  const at = items.findIndex((item) => item === document.activeElement)
  const step = event.key === 'ArrowDown' ? 1 : -1
  items[(at + step + items.length) % items.length]?.focus()
}

// One score of the library: a link that opens it, and a menu of what
// else is done with a score from here.
export function ScoreRow(props: {
  stored: Stored
  // The library has changed, and is to be read again.
  onChanged: () => void
  onProblem: (problem: string | undefined) => void
}) {
  const { stored, onChanged, onProblem } = props
  const { score, title } = stored
  const [open, setOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const menu = useRef<HTMLDivElement>(null)

  // An open menu takes the keyboard, and closes on Escape or a press
  // anywhere else.
  useEffect(() => {
    if (!open) return
    menu.current?.querySelector<HTMLButtonElement>('[role=menuitem]')?.focus()
    const close = () => setOpen(false)
    const pressOutside = (event: PointerEvent) => {
      const inside =
        event.target instanceof Node && menu.current?.contains(event.target)
      if (!inside) close()
    }
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    document.addEventListener('pointerdown', pressOutside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', pressOutside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  function toggle() {
    setDeleting(false)
    setOpen(!open)
  }

  // Runs a menu item's work and closes the menu. What goes wrong is said
  // above the library.
  function run(work: () => Promise<void> | void) {
    setOpen(false)
    onProblem(undefined)
    Promise.resolve()
      .then(work)
      .catch((error: unknown) =>
        onProblem(
          `${title}: ` +
            (error instanceof Error ? error.message : String(error)),
        ),
      )
  }

  async function change(instrument: Instrument) {
    const changed = setInstrument(score, 0, instrument)
    if (typeof changed === 'string') {
      throw new Error(INSTRUMENT_REFUSALS[changed])
    }
    await saveScore(changed)
    onChanged()
  }

  async function remove() {
    await deleteScore(stored.id)
    onChanged()
  }

  const [only, ...others] = score.parts
  return (
    <li>
      <a href={`#/score/${encodeURIComponent(stored.id)}`}>
        <span className="title">{title}</span>
        <span className="detail">
          {score.parts.map((part) => part.instrument).join(', ')}
          {' · '}
          {score.measures.length} measures
          {' · '}
          {new Date(stored.updated).toLocaleDateString()}
        </span>
      </a>
      <div className="row-menu" ref={menu}>
        <button
          aria-label={`More for ${title}`}
          title="More"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={toggle}
        >
          <Icon name="more" />
        </button>
        {open && (
          <div role="menu" aria-label={title} onKeyDown={moveFocus}>
            {/* A score of several parts is changed part by part, in the
                editor. */}
            {only &&
              others.length === 0 &&
              INSTRUMENTS.filter((name) => name !== only.instrument).map(
                (instrument) => (
                  <button
                    key={instrument}
                    role="menuitem"
                    onClick={() => run(() => change(instrument))}
                  >
                    Change to {instrument}
                  </button>
                ),
              )}
            <button
              role="menuitem"
              onClick={() =>
                run(() =>
                  download(
                    `${fileName(title)}.gakufu`,
                    scoreToFile(score),
                    'application/json',
                  ),
                )
              }
            >
              Save a copy
            </button>
            <button
              role="menuitem"
              onClick={() =>
                run(() =>
                  download(
                    `${fileName(title)}.musicxml`,
                    exportMusicXml(score),
                    'application/xml',
                  ),
                )
              }
            >
              Export MusicXML
            </button>
            <button
              role="menuitem"
              className="danger"
              onClick={() => (deleting ? run(remove) : setDeleting(true))}
            >
              {deleting ? 'Really delete?' : 'Delete'}
            </button>
          </div>
        )}
      </div>
    </li>
  )
}
