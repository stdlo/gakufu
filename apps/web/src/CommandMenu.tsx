import { useState } from 'react'
import type { Command, Kind, Place } from './command.ts'
import { COMMANDS } from './commands.ts'
import { KIND_WORD } from './kinds.ts'
import { isOffered, whereOf } from './lookup.ts'
import { Opener, Popover } from './Popover.tsx'
import { getEditor, useEditor } from './store.ts'
import { CommandTool, keepFocus, type Run } from './Tool.tsx'

// The commands whose button stands in a place, as the table has them.
export function commandsAt(place: Place): Command[] {
  return COMMANDS.filter((command) => command.button === place)
}

// The name of the menu of a place, for the button that opens it.
export function menuId(place: Place): string {
  return `menu-${place}`
}

// What a command is called on a button or in a list to choose from.
function nameOf(command: Command): string {
  const { name, oneOf, title } = command
  return name ?? (oneOf ? title.slice(oneOf.length + 2) : title)
}

// A button of a bar that opens the menu of a place. Like a tool, it keeps
// its place and is dimmed where the mode offers nothing of its menu; it
// still opens, and each command there says where it works.
export function MenuOpener(props: {
  place: Place
  className?: string
  title?: string
  children: string
}) {
  const offered = useEditor((editor) =>
    commandsAt(props.place).some((command) =>
      isOffered(command, whereOf(editor)),
    ),
  )
  return (
    <Opener
      popover={menuId(props.place)}
      className={props.className ? `tool ${props.className}` : 'tool'}
      title={props.title}
      dimmed={!offered}
      onPointerDown={keepFocus}
    >
      {props.children}
    </Opener>
  )
}

// A command that asks, as a field that has the answer in force and a button
// that sets another. Where an empty answer takes something away, that has a
// button of its own.
function Asked(props: { command: Command; onRun: Run }) {
  const { command, onRun } = props
  const { answered, ask, title, unanswered } = command
  const inForce = useEditor((editor) => answered?.(editor) ?? '')
  // What was typed and not yet taken, which stays when it is refused.
  const [typed, setTyped] = useState<string>()
  function answer(given: string) {
    const { score } = getEditor()
    onRun(command, given)
    if (getEditor().score !== score) setTyped(undefined)
  }
  return (
    <>
      <form
        className="asked"
        onSubmit={(event) => {
          event.preventDefault()
          answer(typed ?? inForce)
        }}
      >
        <label className="field">
          <span>{nameOf(command)}</span>
          <input
            value={typed ?? inForce}
            title={ask}
            autoComplete="off"
            required
            onChange={(event) => setTyped(event.target.value)}
          />
        </label>
        <button
          type="submit"
          aria-label={`Set ${nameOf(command)}`}
          title={title}
        >
          Set
        </button>
      </form>
      {unanswered && inForce !== '' && (
        <button type="button" onClick={() => answer('')}>
          {unanswered}
        </button>
      )}
    </>
  )
}

// The answers of one choice, as a list to choose from and a button that sets
// the one chosen: the arrow keys may go through a closed list, and each it
// passes is a choice to the browser.
function Choice(props: { name: string; answers: Command[]; onRun: Run }) {
  const { name, answers, onRun } = props
  const [chosen, setChosen] = useState('')
  return (
    <form
      className="asked"
      onSubmit={(event) => {
        event.preventDefault()
        const answer = answers[Number(chosen)]
        setChosen('')
        if (answer) onRun(answer)
      }}
    >
      <label className="field">
        <span>{name}</span>
        <select
          value={chosen}
          required
          onChange={(event) => setChosen(event.target.value)}
        >
          <option value="" disabled hidden>
            Choose
          </option>
          {answers.map((answer, index) => (
            <option key={answer.title} value={index}>
              {nameOf(answer)}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" aria-label={`Set ${name}`} title={name}>
        Set
      </button>
    </form>
  )
}

// What a button of a bar opens: every command whose button
// stands there, read from the table of commands and sorted by what each
// is for, so one added to the table is here with nothing else written.
// Choosing one does it and closes the menu.
export function CommandMenu(props: {
  place: Place
  title: string
  run: Run
  onOpen?: () => void
}) {
  const { place, run } = props
  const commands = commandsAt(place)
  const kinds = [...new Set(commands.map(({ kind }) => kind))]
  const onRun: Run = (command, answer) => {
    document.getElementById(menuId(place))?.hidePopover()
    run(command, answer)
  }
  function group(kind: Kind) {
    const own = commands.filter((command) => command.kind === kind)
    const choices = [...new Set(own.map(({ oneOf }) => oneOf))].filter(
      (name) => name !== undefined,
    )
    const buttons = own.filter(({ oneOf, ask }) => !oneOf && !ask)
    return (
      <fieldset key={kind} className="kind">
        {kinds.length > 1 && <legend>{KIND_WORD[kind]}</legend>}
        {choices.map((name) => (
          <Choice
            key={name}
            name={name}
            answers={own.filter(({ oneOf }) => oneOf === name)}
            onRun={onRun}
          />
        ))}
        {own
          .filter(({ ask }) => ask)
          .map((command) => (
            <Asked key={command.title} command={command} onRun={onRun} />
          ))}
        {buttons.length > 0 && (
          <div className="choices">
            {buttons.map((command) => (
              <CommandTool
                key={command.title}
                command={command}
                run={onRun}
                text={nameOf(command)}
              />
            ))}
          </div>
        )}
      </fieldset>
    )
  }
  return (
    <Popover id={menuId(place)} title={props.title} onOpen={props.onOpen}>
      {kinds.map(group)}
    </Popover>
  )
}
