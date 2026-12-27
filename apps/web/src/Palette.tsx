import { useState } from 'react'
import { COMMANDS, isOffered, type Command } from './commands.ts'
import type { Editor } from './editor.ts'

function matches(command: Command, words: string[]): boolean {
  const title = command.title.toLowerCase()
  return words.every((word) => title.includes(word))
}

// Every command, searched by typing. One the current mode doesn't offer
// says so, and choosing it explains instead of running. A command that needs a value asks
// for it in the same box.
export function Palette(props: {
  mode: Editor['mode']
  onRun: (command: Command, answer: string) => void
  onClose: () => void
}) {
  const [text, setText] = useState('')
  const [index, setIndex] = useState(0)
  const [asking, setAsking] = useState<Command>()
  const words = text.toLowerCase().split(/\s+/).filter(Boolean)
  // While viewing, the commands that edit are listed too, so a search for
  // one finds it and says what it needs.
  const found = asking
    ? []
    : COMMANDS.filter(
        (command) =>
          (isOffered(command, props.mode) || command.in === undefined) &&
          matches(command, words),
      )
  const chosen = found[Math.min(index, found.length - 1)]

  function run(command: Command | undefined) {
    if (!command) return
    if (command.ask && !asking) {
      setAsking(command)
      setText('')
      return
    }
    props.onRun(command, text)
    props.onClose()
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === 'Escape') props.onClose()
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
    <div className="palette" role="dialog" aria-label="Commands">
      <input
        autoFocus
        role="combobox"
        aria-expanded={!asking}
        aria-controls="palette-list"
        aria-activedescendant={
          chosen ? `command-${found.indexOf(chosen)}` : undefined
        }
        aria-label={asking ? asking.ask : 'Search commands'}
        placeholder={asking ? asking.ask : 'Type a command'}
        value={text}
        onChange={(event) => {
          setText(event.target.value)
          setIndex(0)
        }}
        onKeyDown={onKeyDown}
        onBlur={props.onClose}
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
            // The input must keep the focus, or its blur closes the list
            // before the click lands.
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => run(command)}
          >
            <span>{command.title}</span>
            {isOffered(command, props.mode) ? (
              command.key && (
                <kbd>{command.key === ' ' ? 'Space' : command.key}</kbd>
              )
            ) : (
              <kbd>while editing</kbd>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
