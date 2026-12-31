import { useState } from 'react'
import type { Command, Place } from './command.ts'
import { COMMANDS } from './commands.ts'
import type { Topic } from './helpTopics.ts'
import { Icon } from './icons.tsx'
import { KIND_WORD } from './kinds.ts'
import { isOffered, offeredWhen, whereOf } from './lookup.ts'
import { Opener, Popover } from './Popover.tsx'
import { getEditor, useEditor } from './store.ts'
import { keepFocus } from './keepFocus.ts'
import { CommandTool, type Run } from './Tool.tsx'

// The commands whose button stands in a place, as the table has them.
export function commandsAt(place: Place): Command[] {
  return COMMANDS.filter((command) => command.button === place)
}

// The name of the menu of a place, for the button that opens it.
function menuId(place: Place): string {
  return `menu-${place}`
}

// What a command is called on a button or in a list to choose from.
function nameOf(command: Command): string {
  const { name, oneOf, title } = command
  return name ?? (oneOf ? title.slice(oneOf.length + 2) : title)
}

// A button of a bar that opens the menu of a place, with the menu's name on
// it. Like a tool, it keeps its place and is dimmed where the mode offers
// nothing of its menu, and its tooltip says where the menu's commands work;
// it still opens.
export function MenuOpener(props: { place: Place; children: string }) {
  const { children: name } = props
  const commands = commandsAt(props.place)
  const [first] = commands
  const offered = useEditor((editor) =>
    commands.some((command) => isOffered(command, whereOf(editor))),
  )
  const where = first && !offered ? offeredWhen(first) : undefined
  return (
    <Opener
      popover={menuId(props.place)}
      className="tool"
      title={where && `${name}, ${where}`}
      dimmed={!offered}
      onPointerDown={keepFocus}
    >
      <span>{name}</span>
    </Opener>
  )
}

// A command that asks, as a field that has the answer in force and a button
// that sets another. Where an empty answer takes something away, that has a
// button of its own beside it.
export function Asked(props: { command: Command; onRun: Run }) {
  const { command, onRun } = props
  const { answered, ask, isLong, title, unanswered } = command
  const inForce = useEditor((editor) => answered?.(editor) ?? '')
  // What was typed and not yet taken, which stays when it is refused.
  const [typed, setTyped] = useState<string>()
  function answer(given: string) {
    const { score } = getEditor()
    onRun(command, given)
    if (getEditor().score !== score) setTyped(undefined)
  }
  return (
    <form
      className="asked"
      onSubmit={(event) => {
        event.preventDefault()
        answer(typed ?? inForce)
      }}
    >
      <label className="field">
        <span>{nameOf(command)}</span>
        {isLong ? (
          <textarea
            value={typed ?? inForce}
            title={ask}
            rows={3}
            required
            onChange={(event) => setTyped(event.target.value)}
          />
        ) : (
          <input
            value={typed ?? inForce}
            title={ask}
            autoComplete="off"
            required
            onChange={(event) => setTyped(event.target.value)}
          />
        )}
      </label>
      <button type="submit" aria-label={`Set ${nameOf(command)}`} title={title}>
        Set
      </button>
      {unanswered && inForce !== '' && (
        <button
          type="button"
          aria-label={unanswered}
          title={unanswered}
          onClick={() => answer('')}
        >
          <Icon name="erase" />
        </button>
      )}
    </form>
  )
}

// The answers of one choice, as a list to choose from and a button that sets
// the one chosen: the arrow keys may go through a closed list, and each it
// passes is a choice to the browser. The list stands at the answer in force
// where the table says which that is.
function Choice(props: { name: string; answers: Command[]; onRun: Run }) {
  const { name, answers, onRun } = props
  const inForce = useEditor((editor) =>
    answers.findIndex((answer) => answer.isInForce?.(editor)),
  )
  // The place in the list of what was chosen and not yet set.
  const [chosen, setChosen] = useState<string>()
  const shown = chosen ?? (inForce < 0 ? '' : String(inForce))
  return (
    <form
      className="asked"
      onSubmit={(event) => {
        event.preventDefault()
        const answer = answers[Number(shown)]
        setChosen(undefined)
        if (answer) onRun(answer)
      }}
    >
      <label className="field">
        <span>{name}</span>
        <select
          value={shown}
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

// Commands that are for one thing: the choices among them as lists, those
// that ask as fields, and the others as buttons.
export function CommandGroup(props: {
  legend?: string
  commands: Command[]
  onRun: Run
}) {
  const { legend, commands, onRun } = props
  const choices = [...new Set(commands.map(({ oneOf }) => oneOf))].filter(
    (name) => name !== undefined,
  )
  const buttons = commands.filter(({ oneOf, ask }) => !oneOf && !ask)
  return (
    <fieldset className="kind">
      {legend && <legend>{legend}</legend>}
      {choices.map((name) => (
        <Choice
          key={name}
          name={name}
          answers={commands.filter(({ oneOf }) => oneOf === name)}
          onRun={onRun}
        />
      ))}
      {commands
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

// Closes a popover and then runs, so that what came of it is said in sight.
export function closingFirst(popover: string, run: Run): Run {
  return (command, answer) => {
    document.getElementById(popover)?.hidePopover()
    run(command, answer)
  }
}

// What a button of a bar opens: every command whose button stands there,
// read from the table of commands and sorted by what each is for, so one
// added to the table is here with nothing else written. Choosing one does it
// and closes the menu.
export function CommandMenu(props: {
  place: Place
  title: string
  run: Run
  // The entry of Help about it.
  about?: Topic
}) {
  const { place, run } = props
  const kinds = [...Map.groupBy(commandsAt(place), ({ kind }) => kind)]
  return (
    <Popover id={menuId(place)} title={props.title} about={props.about}>
      {kinds.map(([kind, commands]) => (
        <CommandGroup
          key={kind}
          legend={kinds.length > 1 ? KIND_WORD[kind] : undefined}
          commands={commands}
          onRun={closingFirst(menuId(place), run)}
        />
      ))}
    </Popover>
  )
}
