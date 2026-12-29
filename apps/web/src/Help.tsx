import { useState } from 'react'
import type { Command, Kind } from './command.ts'
import { COMMANDS } from './commands.ts'
import { MODE_WORD, type ModeName } from './editor.ts'
import { keyName } from './keyNames.ts'
import { KIND_WORD, KINDS, PLACE_WORD } from './kinds.ts'
import { commandById, keysOf, offeredWhen } from './lookup.ts'
import { Icon } from './icons.tsx'
import { Opener, Popover } from './Popover.tsx'
import { hint, keepFocus } from './Tool.tsx'

// What each mode is for, in the order they are learned.
const MODE_USE: [ModeName, string][] = [
  ['view', 'Reading and playing. Nothing you press or click changes it.'],
  ['normal', 'Keys and the pointer move, select, and change what is selected.'],
  ['notes', 'Letters write notes, and a click on a staff puts one there.'],
  ['measures', 'Whole measures are selected, to copy, delete, or repeat.'],
  ['fingers', 'A digit fingers the selected note and goes on to the next.'],
  ['lyrics', 'Words are typed under the notes.'],
  ['chords', 'Chord symbols are typed over the notes.'],
]

const LENGTH_IDS = COMMANDS.flatMap(({ id }) =>
  id?.startsWith('length-') ? [id] : [],
)

// What is done first, each with the commands that do it.
const FIRST: [string, string[]][] = [
  ['Turn editing on', ['edit']],
  ['Select a note: click or tap it, or go to it', ['previous', 'next']],
  ['Change its pitch: drag it up or down, or', ['up', 'down']],
  ['Change its length', LENGTH_IDS],
  ['Delete it', ['delete']],
  ['Write notes', ['notes']],
  ['Take back a mistake', ['undo']],
  ['Select whole measures', ['measures']],
  ['Copy what is selected to another place', ['copy', 'paste']],
  ['Add a measure', ['addMeasure']],
  ['Type a key, a time, or a tempo, as “key G”', ['line']],
  ['Hear it', ['play']],
]

// Commands that follow one another in the table and are told in one line:
// the answers of one choice, or those the key hints say in the same words.
type Line = { commands: Command[] }

function linesOf(commands: Command[]): Line[] {
  const lines: Line[] = []
  for (const command of commands) {
    const last = lines.at(-1)?.commands
    const before = last?.at(-1)
    const together =
      before !== undefined &&
      ((command.oneOf !== undefined && command.oneOf === before.oneOf) ||
        (command.hint !== undefined && command.hint === before.hint))
    if (last && together) last.push(command)
    else lines.push({ commands: [command] })
  }
  return lines
}

// What a line is called: its choice, its one command, or its first and last.
function titleOf({ commands }: Line): string {
  const [first] = commands
  const last = commands.at(-1)
  if (!first || !last) return ''
  if (first.oneOf) return first.oneOf
  if (commands.length === 1) return first.title
  const join = commands.length === 2 ? ', ' : ' to '
  return `${first.title}${join}${last.title}`
}

function keysTold(commands: Command[]): string | undefined {
  const keys = commands.flatMap((command) => keysOf(command).slice(0, 1))
  if (keys.length === 0) return undefined
  const [only] = commands
  if (commands.length === 1 && only) {
    return keysOf(only)
      .map((key) => keyName(key))
      .join(' or ')
  }
  const names = keys.map((key) => keyName(key))
  return names.length > 2 ? `${names[0]} to ${names.at(-1)}` : names.join(' ')
}

// Where a command's button stands, with the mode it needs when it has one.
function buttonTold(command: Command): string | undefined {
  const via = command.via ? commandById(command.via) : command
  if (!via.button) return undefined
  const named = command.via ? `“${via.name ?? via.title}”, ` : ''
  const when = offeredWhen(via)
  const needsMode = when !== undefined && when !== 'while editing'
  return `${named}${PLACE_WORD[via.button]}${needsMode ? `, ${when}` : ''}`
}

// What is typed on the line to run a command: its own word, or its choice's
// word and what follows it.
function typedTold({ commands }: Line): string | undefined {
  const [first] = commands
  if (!first) return undefined
  if (first.said) return `:${first.said}`
  if (!first.typed) return undefined
  if (first.oneOf) return `:${first.typed.split(' ')[0]} …`
  return first.ask ? `:${first.typed} …` : `:${first.typed}`
}

function Row(props: { line: Line }) {
  const { line } = props
  const [first] = line.commands
  if (!first) return null
  const keys = keysTold(line.commands)
  const button = buttonTold(first)
  const typed = typedTold(line)
  return (
    <li>
      <span>{titleOf(line)}</span>
      <small>
        {keys && <kbd>{keys}</kbd>}
        {button && <span className="where">{button}</span>}
        {typed && <code>{typed}</code>}
      </small>
    </li>
  )
}

// The keys of what is done first, and where its button stands, with the
// button's name when it is one command's.
function First(props: { commands: Command[] }) {
  const [first] = props.commands
  if (!first?.button) return null
  const isOne = props.commands.length === 1
  return (
    <small>
      <kbd>{keysTold(props.commands)}</kbd>
      <span className="where">
        {isOne && `“${first.name ?? first.title}”, `}
        {PLACE_WORD[first.button]}
      </span>
    </small>
  )
}

// Whether a line's own words have every word searched for: its titles and
// what is typed for it.
function matches(line: Line, words: string[]): boolean {
  const told = [
    titleOf(line),
    ...line.commands.flatMap(({ title, typed, said }) => [title, typed, said]),
  ]
    .join(' ')
    .toLowerCase()
  return words.every((word) => told.includes(word))
}

// Whether the heading a line stands under has every word searched for.
function isUnder(kind: Kind, words: string[]): boolean {
  const heading = KIND_WORD[kind].toLowerCase()
  return words.every((word) => heading.includes(word))
}

// Where everything is: what each mode is for, and each kind of thing with
// its key, its button, and its typed word side by side. All of it is read
// from the table of commands, so it says what the keys and the bars do.
export function Help() {
  const [text, setText] = useState('')
  const words = text.toLowerCase().split(/\s+/).filter(Boolean)
  const sections = KINDS.map((kind) => ({
    kind,
    lines: linesOf(COMMANDS.filter((command) => command.kind === kind)),
  }))
  // What is called by the words comes before the rest of a kind that is.
  const found = [
    ...sections.flatMap(({ lines }) =>
      lines.filter((line) => matches(line, words)),
    ),
    ...sections.flatMap(({ kind, lines }) =>
      isUnder(kind, words) ? lines.filter((line) => !matches(line, words)) : [],
    ),
  ]
  return (
    <Popover id="help" title="Help" isWide>
      <input
        type="search"
        aria-label="Search Help"
        placeholder="Search: a note, a rest, a key…"
        autoComplete="off"
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      {words.length > 0 ? (
        <ul className="help-rows" aria-label="Found">
          {found.map((line) => (
            <Row key={titleOf(line)} line={line} />
          ))}
          {found.length === 0 && <li>Nothing here has those words.</li>}
        </ul>
      ) : (
        <>
          <h3>First things</h3>
          <ol className="help-rows">
            {FIRST.map(([what, ids]) => (
              <li key={what}>
                <span>{what}</span>
                <First commands={ids.map(commandById)} />
              </li>
            ))}
          </ol>
          <h3>Modes</h3>
          <ul className="help-rows">
            {MODE_USE.map(([mode, use]) => {
              const way = commandById(mode === 'view' ? 'view' : mode)
              return (
                <li key={mode}>
                  <span>
                    <strong>{MODE_WORD[mode]}</strong> {use}
                  </span>
                  <small>
                    <kbd>{keysTold([way])}</kbd>
                    <span className="where">
                      “{MODE_WORD[mode]}”, {PLACE_WORD[way.button ?? 'edit']}
                    </span>
                  </small>
                </li>
              )
            })}
            <li>
              <span>
                Esc goes back to Normal from any mode and keeps what was
                written. A key or a button that does nothing where you are says
                where it works, and offers the way there.
              </span>
            </li>
          </ul>
          <h3>Where each thing is done</h3>
          {sections.map(({ kind, lines }) => (
            <details key={kind}>
              <summary>{KIND_WORD[kind]}</summary>
              {kind === 'files' && (
                <p>
                  Files are opened from the library: “Open a file”, “Import
                  PDF”, and “Paste a tab”.
                </p>
              )}
              <ul className="help-rows">
                {lines.map((line) => (
                  <Row key={titleOf(line)} line={line} />
                ))}
              </ul>
            </details>
          ))}
        </>
      )}
    </Popover>
  )
}

// The button that opens Help: with its word on a bar, and alone at the end
// of a phone's status line.
export function HelpOpener() {
  return (
    <Opener
      popover="help"
      className="tool help-opener"
      title={hint(commandById('help'))}
      onPointerDown={keepFocus}
    >
      <Icon name="help" />
      <span>Help</span>
    </Opener>
  )
}
