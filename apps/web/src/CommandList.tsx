import { useLayoutEffect, useRef, useState } from 'react'
import { keyName } from './keyNames.ts'
import { useLeaving } from './leaving.ts'

// What the list needs of a command, whatever the command is of.
type Listable = {
  title: string
  // A finger's word for it.
  byTouch?: string
  // What else it is called.
  words?: string
  // What it asks for before it runs.
  ask?: string
}

type Row<Command> = { command: Command; keys: string[] }

// Whether a command has every word typed, in its title, in a finger's word for
// it, or in what else it is called.
function matches(command: Listable, words: string[]): boolean {
  const { title, byTouch = '', words: also = '' } = command
  const told = `${title} ${byTouch} ${also}`.toLowerCase()
  return words.every((word) => told.includes(word))
}

// Whether each word typed begins one of the title's, as 'tone' does in 'a
// tone' and not in 'a semitone'.
function beginsWords(command: Listable, words: string[]): boolean {
  const title = ` ${command.title.toLowerCase()}`
  return words.every((word) => title.includes(` ${word}`))
}

// A list of commands with their keys, over the page, searched by typing. A
// command that needs a value asks for it in the same box.
export function CommandList<Command extends Listable>(props: {
  // Its name, and what its box asks for.
  name: string
  search: string
  rows: Row<Command>[]
  // What is said beside a command's title.
  notesOf?: (command: Command) => string[]
  onRun: (command: Command, answer: string) => void
  onClose: () => void
}) {
  const [text, setText] = useState('')
  const [index, setIndex] = useState(0)
  const [asking, setAsking] = useState<Command>()
  const box = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const { search, onClose } = props

  useLeaving(box, true, onClose, onClose)

  // As a popover it lies over whatever else is open.
  useLayoutEffect(() => {
    box.current?.showPopover()
    input.current?.focus()
  }, [])

  const words = text.toLowerCase().split(/\s+/).filter(Boolean)
  const found = asking
    ? []
    : props.rows
        .filter(({ command }) => matches(command, words))
        .toSorted(
          (a, b) =>
            Number(beginsWords(b.command, words)) -
            Number(beginsWords(a.command, words)),
        )
  const chosen = found[Math.min(index, found.length - 1)]

  function run(command: Command | undefined) {
    if (!command) return
    if (command.ask && !asking) {
      setAsking(command)
      setText('')
      input.current?.focus()
      return
    }
    props.onRun(command, text)
    onClose()
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === 'Enter') {
      // The rest of the key press would go to the first button of what the
      // command opens, and press that.
      event.preventDefault()
      run(asking ?? chosen?.command)
    }
    // The list has one place for the keyboard, its text box.
    else if (event.key === 'Tab') event.preventDefault()
    else if (event.key === 'ArrowDown') {
      event.preventDefault()
      setIndex(Math.min(index + 1, found.length - 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setIndex(Math.max(index - 1, 0))
    }
  }

  return (
    <div
      ref={box}
      className="palette"
      popover="manual"
      role="dialog"
      aria-label={props.name}
      // The text box keeps the focus through a press elsewhere on the list,
      // for typing on.
      onPointerDown={(event) => {
        if (event.target !== input.current) event.preventDefault()
      }}
    >
      <input
        ref={input}
        role="combobox"
        aria-expanded={!asking}
        aria-controls="palette-list"
        aria-activedescendant={
          chosen ? `command-${found.indexOf(chosen)}` : undefined
        }
        aria-label={asking ? asking.ask : search}
        placeholder={asking ? asking.ask : search}
        autoComplete="off"
        enterKeyHint="go"
        value={text}
        onKeyDown={onKeyDown}
        onChange={(event) => {
          setText(event.target.value)
          setIndex(0)
        }}
      />
      <ul id="palette-list" role="listbox">
        {found.map((row, position) => (
          <li
            key={`${row.command.title} ${row.keys.join()}`}
            id={`command-${position}`}
            role="option"
            aria-selected={row === chosen}
            ref={(element) => {
              if (row === chosen) element?.scrollIntoView({ block: 'nearest' })
            }}
            onClick={() => run(row.command)}
          >
            <span>{row.command.title}</span>
            {props.notesOf?.(row.command).map((note) => (
              <small key={note}>{note}</small>
            ))}
            {row.keys.length > 0 && (
              <kbd>{row.keys.map((key) => keyName(key)).join(' or ')}</kbd>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
