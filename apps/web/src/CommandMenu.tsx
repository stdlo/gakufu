import type { Command, Place } from './command.ts'
import { COMMANDS } from './commands.ts'
import type { HelpEntry } from './helpEntries.ts'
import { KIND_WORD } from './kinds.ts'
import { isOffered, offeredWhen, whereOf } from './lookup.ts'
import { Opener, Popover } from './Popover.tsx'
import { useEditor } from './store.ts'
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

// What a command is called on a button.
function nameOf({ name, title }: Command): string {
  return name ?? title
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

// Commands that are for one thing, as buttons.
function CommandGroup(props: {
  legend: string | undefined
  commands: Command[]
  onRun: Run
}) {
  const { legend, commands, onRun } = props
  return (
    <fieldset className="kind">
      {legend && <legend>{legend}</legend>}
      <div className="choices">
        {commands.map((command) => (
          <CommandTool
            key={command.title}
            command={command}
            run={onRun}
            text={nameOf(command)}
          />
        ))}
      </div>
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
  about?: HelpEntry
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
