import { useRef } from 'react'
import { ListedTool, TransposeOpener } from './Bars.tsx'
import { commandsAt, MenuOpener } from './CommandMenu.tsx'
import type { Command, Place, TouchPlace } from './command.ts'
import { COMMANDS } from './commands.ts'
import { useLeaving } from './leaving.ts'
import { isOffered, whereOf } from './lookup.ts'
import { getEditor } from './store.ts'
import { Tool, type Run } from './Tool.tsx'

// What the kit has no room for, in a sheet over it: playing what is selected
// round and round, what can be put on it, what can be done around it, and the
// search of every command for the rest. The table of commands says what is in it. It has only what
// the mode offers and the kit has no button for, the ways to other kits
// first, and closes at a choice.
export function PlusSheet(props: { run: Run; onClose: () => void }) {
  const { onClose } = props
  const box = useRef<HTMLDivElement>(null)
  useLeaving(box, true, onClose, onClose)
  const where = whereOf(getEditor())
  const run: Run = (command, answer) => {
    onClose()
    props.run(command, answer)
  }
  const commandsIn = (part: TouchPlace) =>
    COMMANDS.filter(
      (command) =>
        command.touch === part &&
        command.id !== where.mode &&
        !command.kits?.some((mode) => mode === where.mode) &&
        isOffered(command, where),
    )
  const tools = (commands: Command[]) =>
    commands.map((command) => (
      <ListedTool key={command.title} command={command} run={run} />
    ))
  const menu = (place: Place, says: string) =>
    commandsAt(place).some((command) => isOffered(command, where)) && (
      <MenuOpener place={place}>{says}</MenuOpener>
    )
  const putOn = commandsIn('putOn')
  return (
    <div className="plus-sheet" role="dialog" aria-label="More" ref={box}>
      <Tool id="repeat" run={run} icon="repeat" text="Repeat" />
      <section>
        <h2>Put on it</h2>
        <div>
          {tools(putOn.filter(({ kind }) => kind === 'modes'))}
          {menu('marks', 'Marks')}
          {menu('octaves', 'Octave lines')}
          {tools(putOn.filter(({ kind }) => kind !== 'modes'))}
        </div>
      </section>
      <section>
        <h2>Around it</h2>
        <div>
          {tools(commandsIn('around'))}
          {where.mode !== 'measures' && menu('measure', 'Measure')}
          <TransposeOpener />
        </div>
      </section>
      <Tool id="palette" run={run} icon="search" text="Everything else" />
    </div>
  )
}
