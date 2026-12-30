import type { Command } from './command.ts'
import { CommandList } from './CommandList.tsx'
import { COMMANDS } from './commands.ts'
import { MODE_WORD } from './editor.ts'
import { keysIn } from './keys.ts'
import { isOffered, keysNow, offeredWhen, type Where } from './lookup.ts'
import { useHasKeyboard } from './pointer.ts'

// Which commands the list holds: every one, or those with a key that is
// live where the editor is.
export type Listed = 'commands' | 'keys'

// The editor's commands: every one, where one the current mode doesn't offer
// says so and choosing it explains instead of running, or only the mode's
// keys.
export function Palette(props: {
  listed: Listed
  where: Where
  onRun: (command: Command, answer: string) => void
  onClose: () => void
}) {
  const { where } = props
  // A line to type a command on is for a keyboard alone.
  const hasKeyboard = useHasKeyboard()
  const isOfKeys = props.listed === 'keys'
  const rows = isOfKeys
    ? keysIn(where)
    : COMMANDS.filter(({ id }) => hasKeyboard || id !== 'line').map(
        (command) => ({ command, keys: keysNow(command, where.arrows) }),
      )
  return (
    <CommandList
      name={isOfKeys ? 'Keys' : 'Commands'}
      search={isOfKeys ? `Keys in ${MODE_WORD[where.mode]}` : 'Search commands'}
      rows={rows}
      notesOf={(command) => {
        const when = isOffered(command, where) ? [] : offeredWhen(command)
        return [command.detail?.() ?? [], when ?? []].flat()
      }}
      onRun={props.onRun}
      onClose={props.onClose}
    />
  )
}
