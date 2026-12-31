import {
  answersFound,
  choicesFound,
  isQuestion,
  typedName,
  type Choice,
} from './choices.ts'
import type { Command } from './command.ts'
import { CommandList, type Listed as InList } from './CommandList.tsx'
import { MODE_WORD } from './editor.ts'
import { found } from './finding.ts'
import { rowOf } from './FoundRows.tsx'
import { keysIn } from './keys.ts'
import type { Where } from './lookup.ts'
import { useHasKeyboard } from './pointer.ts'
import { useEditor } from './store.ts'
import { noteUsed } from './used.ts'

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
  const { where, onRun, onClose } = props
  const editor = useEditor((editor) => editor)
  const hasKeyboard = useHasKeyboard()
  if (props.listed === 'keys') {
    return (
      <CommandList
        name="Keys"
        search={`Keys in ${MODE_WORD[where.mode]}`}
        find={(text) =>
          found(
            keysIn(where).map((row) => ({ ...row, ...row.command })),
            text,
          ).map(({ command, keys, title }) => ({
            thing: command,
            row: { title, keys },
          }))
        }
        onRun={(command) => onRun(command, '')}
        onClose={onClose}
      />
    )
  }
  const listed = (choice: Choice): InList<Choice> => ({
    thing: choice,
    row: rowOf(choice, where, hasKeyboard),
    asks: isQuestion(choice) ? choice.asks : undefined,
  })
  return (
    <CommandList<Choice>
      name="Commands"
      search="Search commands"
      find={(text, asking) => {
        const choices =
          asking && isQuestion(asking)
            ? answersFound(asking, text, editor)
            : // A line to type a command on is for a keyboard alone.
              choicesFound(text, editor, where).filter(
                ({ command }) => hasKeyboard || command?.id !== 'line',
              )
        return choices.map(listed)
      }}
      onRun={(choice, typed) => {
        const { command } = choice
        if (!command) return
        noteUsed(typedName(command))
        onRun(command, isQuestion(choice) ? typed : choice.answer)
      }}
      onClose={onClose}
    />
  )
}
