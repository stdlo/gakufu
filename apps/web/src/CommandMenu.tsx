import type { Command, Place } from './command.ts'
import { COMMANDS } from './commands.ts'
import { CommandTool, type Run } from './Tool.tsx'

// The commands whose button stands in a place, as the table has them.
export function commandsAt(place: Place): Command[] {
  return COMMANDS.filter((command) => command.button === place)
}

// What a command is called on a button.
function nameOf({ name, title }: Command): string {
  return name ?? title
}

// Commands that are for one thing, as buttons.
export function CommandGroup(props: {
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
