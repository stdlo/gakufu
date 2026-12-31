import { useRef } from 'react'
import { ListedTool } from './Bars.tsx'
import type { Command, TouchPlace } from './command.ts'
import { COMMANDS } from './commands.ts'
import { useLeaving } from './leaving.ts'
import { asTool, isOffered, whereOf } from './lookup.ts'
import { commandsIn, type MenuName } from './menus.ts'
import { PictureOpener } from './PictureMenu.tsx'
import { getEditor } from './store.ts'
import { Tool, type Run } from './Tool.tsx'
import { TransposeOpener } from './Transpose.tsx'

// What the kit has no room for, in a sheet over it: playing what is selected
// round and round, what can be put on it, what can be done around it, and the
// search of every command for the rest. The table of commands says what is in it. It has only what
// the mode offers and the kit has no button for, the ways to other kits
// first, and closes at a choice.
export function PlusSheet(props: {
  run: Run
  // Closed by a choice, which it then says, or without one.
  onClose: (chosen?: Command) => void
}) {
  const { onClose } = props
  const box = useRef<HTMLDivElement>(null)
  const leave = () => onClose()
  useLeaving(box, true, leave, leave)
  const where = whereOf(getEditor())
  const run: Run = (command, answer) => {
    props.run(command, answer)
    onClose(command)
  }
  const toolsIn = (part: TouchPlace) =>
    COMMANDS.filter(
      (command) =>
        command.touch === part &&
        command.id !== where.mode &&
        !command.kits?.some((mode) => mode === where.mode) &&
        isOffered(asTool(command), where),
    )
  const tools = (commands: Command[]) =>
    commands.map((command) => (
      <ListedTool key={command.title} command={command} run={run} />
    ))
  const menu = (name: MenuName) =>
    commandsIn(name, where).some((command) => isOffered(command, where)) && (
      <PictureOpener menu={name} />
    )
  const putOn = toolsIn('putOn')
  return (
    <div className="plus-sheet" role="dialog" aria-label="More" ref={box}>
      <Tool id="repeat" run={run} icon="repeat" text="Repeat" />
      <section>
        <h2>Put on it</h2>
        <div>
          {tools(putOn.filter(({ kind }) => kind === 'modes'))}
          {menu('marks')}
          {menu('octaves')}
          {tools(putOn.filter(({ kind }) => kind !== 'modes'))}
        </div>
      </section>
      <section>
        <h2>Around it</h2>
        <div>
          {tools(toolsIn('around'))}
          {where.mode !== 'measures' && menu('measure')}
          <TransposeOpener />
        </div>
      </section>
      <Tool id="palette" run={run} icon="search" text="Everything else" />
    </div>
  )
}
