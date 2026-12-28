import { useRef, useState } from 'react'
import { COMMANDS, isOffered, keysText, type Command } from './commands.ts'
import type { Editor } from './editor.ts'
import { useLeaving } from './leaving.ts'

// When a command that is not offered now would be.
function offeredWhen(command: Command): string {
  if (command.in === 'view') return 'while viewing'
  if (command.in === 'entry') return 'in note entry'
  return 'while editing'
}

function matches(command: Command, words: string[]): boolean {
  const title = command.title.toLowerCase()
  return words.every((word) => title.includes(word))
}

// Every command, searched by typing. One the current mode doesn't offer
// says so, and choosing it explains instead of running. A command that
// needs a value asks for it in the same box.
export function Palette(props: {
  mode: Editor['mode']
  onRun: (command: Command, answer: string) => void
  onClose: () => void
}) {
  const [text, setText] = useState('')
  const [index, setIndex] = useState(0)
  const [asking, setAsking] = useState<Command>()
  const box = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const { onClose } = props

  useLeaving(box, true, onClose)

  const words = text.toLowerCase().split(/\s+/).filter(Boolean)
  // Every command is listed in every mode, with its keys, so the list is
  // also where the keys are looked up. One the mode doesn't offer says
  // when it is.
  const found = asking
    ? []
    : COMMANDS.filter((command) => matches(command, words))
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
    if (event.key === 'Escape') onClose()
    else if (event.key === 'Enter') run(asking ?? chosen)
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
      role="dialog"
      aria-label="Commands"
      // The text box keeps the focus through a press elsewhere on the list,
      // for typing on.
      onPointerDown={(event) => {
        if (event.target !== input.current) event.preventDefault()
      }}
    >
      <input
        ref={input}
        autoFocus
        role="combobox"
        aria-expanded={!asking}
        aria-controls="palette-list"
        aria-activedescendant={
          chosen ? `command-${found.indexOf(chosen)}` : undefined
        }
        aria-label={asking ? asking.ask : 'Search commands'}
        placeholder={asking ? asking.ask : 'Type a command'}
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
        {found.map((command, position) => (
          <li
            key={command.title}
            id={`command-${position}`}
            role="option"
            aria-selected={command === chosen}
            ref={(element) => {
              if (command === chosen)
                element?.scrollIntoView({ block: 'nearest' })
            }}
            onClick={() => run(command)}
          >
            <span>{command.title}</span>
            {!isOffered(command, props.mode) && (
              <small>{offeredWhen(command)}</small>
            )}
            {keysText(command) && <kbd>{keysText(command)}</kbd>}
          </li>
        ))}
      </ul>
    </div>
  )
}
