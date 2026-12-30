import { useLayoutEffect, useRef, useState } from 'react'
import type { Command } from './command.ts'
import { COMMANDS } from './commands.ts'
import { isOffered, keysNow, offeredWhen, type Where } from './lookup.ts'
import { MODE_WORD } from './editor.ts'
import { keyName } from './keyNames.ts'
import { keysIn } from './keys.ts'
import { useLeaving } from './leaving.ts'
import { useHasKeyboard } from './pointer.ts'

// Which commands the list holds: every one, or those with a key that is
// live where the editor is.
export type Listed = 'commands' | 'keys'

// Whether a command has every word typed, in its title, in a finger's word for
// it, or in what else it is called.
function matches(command: Command, words: string[]): boolean {
  const { title, byTouch = '', words: also = '' } = command
  const told = `${title} ${byTouch} ${also}`.toLowerCase()
  return words.every((word) => told.includes(word))
}

// Whether each word typed begins one of the title's, as 'tone' does in 'a
// tone' and not in 'a semitone'.
function beginsWords(command: Command, words: string[]): boolean {
  const title = ` ${command.title.toLowerCase()}`
  return words.every((word) => title.includes(` ${word}`))
}

// The commands, searched by typing: every one, where one the current mode
// doesn't offer says so and choosing it explains instead of running, or
// only the mode's keys. A command that needs a value asks for it in the
// same box.
export function Palette(props: {
  listed: Listed
  where: Where
  onRun: (command: Command, answer: string) => void
  onClose: () => void
}) {
  const [text, setText] = useState('')
  const [index, setIndex] = useState(0)
  const [asking, setAsking] = useState<Command>()
  const box = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const { onClose } = props

  useLeaving(box, true, onClose, onClose)

  // As a popover it lies over whatever else is open.
  useLayoutEffect(() => {
    box.current?.showPopover()
    input.current?.focus()
  }, [])

  // A line to type a command on is for a keyboard alone.
  const hasKeyboard = useHasKeyboard()
  const words = text.toLowerCase().split(/\s+/).filter(Boolean)
  const rows =
    props.listed === 'keys'
      ? keysIn(props.where)
      : COMMANDS.filter(({ id }) => hasKeyboard || id !== 'line').map(
          (command) => ({
            command,
            keys: keysNow(command, props.where.arrows),
          }),
        )
  const found = asking
    ? []
    : rows
        .filter(({ command }) => matches(command, words))
        .toSorted(
          (a, b) =>
            Number(beginsWords(b.command, words)) -
            Number(beginsWords(a.command, words)),
        )
  const chosen = found[Math.min(index, found.length - 1)]
  const search =
    props.listed === 'keys'
      ? `Keys in ${MODE_WORD[props.where.mode]}`
      : 'Search commands'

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
      aria-label={props.listed === 'keys' ? 'Keys' : 'Commands'}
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
            {row.command.detail && <small>{row.command.detail()}</small>}
            {!isOffered(row.command, props.where) && (
              <small>{offeredWhen(row.command)}</small>
            )}
            {row.keys.length > 0 && (
              <kbd>{row.keys.map((key) => keyName(key)).join(' or ')}</kbd>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
